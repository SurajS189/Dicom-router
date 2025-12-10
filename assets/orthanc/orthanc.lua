-- OnStableSeriesExport.lua

-- To get the export path and webhookurl from Orthanc config file
local luaConfig = (GetOrthancConfiguration()["LuaScriptsVariables"] or {})
local exportFolder = luaConfig["OrthancSeriesExportFolder"]
local WEBHOOK_URL = luaConfig["RouterStableSeriesURL"]

if exportFolder ~= nil then
  os.execute("mkdir -p " .. exportFolder)
else
  error("OrthancSeriesExportFolder is not defined in LuaScriptsVariables")
end


-- Generic notifier using HttpPost for external URLs
local function notifyWebhook(eventName, payloadTable)
  local jsonPayload = DumpJson(payloadTable)
  local ok, err = HttpPost(
    WEBHOOK_URL,
    jsonPayload,
    { ["Content-Type"] = "application/json" }
  )
  if ok then
    print(eventName .. ": Notification sent successfully.")
  else
    print(eventName .. ": Failed to send notification: " .. tostring(err))
  end
end

-- Get current timestamp
local function GetTimestamp()
  return os.date("%Y%m%d_%H%M%S")
end

-- Triggered when a new DICOM instance is stored
function OnStoredInstance(instanceId, tags, metadata, origin)
  local iid = tostring(instanceId or "<nil>")
  print("OnStoredInstance triggered for InstanceID: " .. iid)
end

----------------------------------------------------------------
-- Helper: detect Structured Report instances
-- Recognizes Series/Instance Modality == "SR" and SOP Class UIDs
-- in the 1.2.840.10008.5.1.4.1.1.88.* SR family.
----------------------------------------------------------------
local function isStructuredReport(itags)
  if not itags then return false end
  local modality = tostring(itags.Modality or ""):upper()
  if modality == "SR" then
    return true
  end
  local sopClass = tostring(itags.SOPClassUID or "")
  -- Match the SR SOP Class UID family prefix: 1.2.840.10008.5.1.4.1.1.88
  if sopClass:match("^1%.2%.840%.10008%.5%.1%.4%.1%.1%.88") then
    return true
  end
  return false
end

----------------------------------------------------------------
-- Create a single ZIP that contains DICOM (.dcm) for all series,
-- and PNGs ONLY if the series modality is Ultrasound (US).
-- Flat archive: no subfolders inside the ZIP.
----------------------------------------------------------------
local function CreateFlatZipWithDcmAndPng(seriesId, seriesFolder, seriesUID, timestamp, isUltrasound)
  local function toInstanceId(item)
    if type(item) == "string" then
      return item
    elseif type(item) == "table" then
      return item.ID or item.Id or item.id or item["ID"] or item["Id"] or item["id"]
    end
    return nil
  end

  -- Workspace where we place raw DICOMs and (optionally) PNGs before zipping
  local work = seriesFolder .. "/flat_" .. timestamp
  os.execute('mkdir -p ' .. string.format("%q", work))

  -- List all instances in the series
  local instances = ParseJson(RestApiGet('/series/' .. seriesId .. '/instances?simplify'))
  if type(instances) ~= "table" or #instances == 0 then
    print("[FLAT-ZIP] No instances found (or unexpected response) for series " .. tostring(seriesId))
    return nil, 0, 0
  end

  local totalPngs, totalDcMs = 0, 0

  for _, item in ipairs(instances) do
    local iid = toInstanceId(item)
    if not iid then
      print("[FLAT-ZIP] WARN: Could not resolve instance ID from element: " .. DumpJson(item, true))
    else
      -- Read tags to get SOPInstanceUID and number of frames
      local itags = ParseJson(RestApiGet('/instances/' .. iid .. '/tags?simplify'))
      local sop   = itags.SOPInstanceUID or iid
      local nframes = tonumber(itags.NumberOfFrames or "1") or 1

      local instanceIsSR = isStructuredReport(itags)
      if instanceIsSR then
        print(string.format("[FLAT-ZIP] Instance %s detected as Structured Report (SR) - skipping PNG generation for this instance.", tostring(iid)))
      end

      -- 1) Always write the original DICOM
      local dcmBytes = RestApiGet('/instances/' .. iid .. '/file')
      do
        local out = string.format("%s/%s.dcm", work, sop)
        local fh = assert(io.open(out, "wb"))
        fh:write(dcmBytes)
        fh:close()
        totalDcMs = totalDcMs + 1
      end

      -- 2) PNGs only for Ultrasound (US)
      if isUltrasound and (not instanceIsSR) then
        if nframes > 1 then
          for f = 0, (nframes - 1) do
            local png = RestApiGet('/instances/' .. iid .. '/frames/' .. f .. '/rendered?accept=png')
            if png ~= nil then
              local out = string.format("%s/%s_frame%04d.png", work, sop, f)
              local fh = assert(io.open(out, "wb"))
              fh:write(png)
              fh:close()
              totalPngs = totalPngs + 1
            end
          end
        else
          local png = RestApiGet('/instances/' .. iid .. '/rendered?accept=png')
          if png ~= nil then
            local out = string.format("%s/%s.png", work, sop)
            local fh = assert(io.open(out, "wb"))
            fh:write(png)
            fh:close()
            totalPngs = totalPngs + 1
          end
        end
      end
    end
  end

  if totalDcMs == 0 then
    print("[FLAT-ZIP] No DICOMs exported for series " .. tostring(seriesId))
  end
  if not isUltrasound then
    print("[FLAT-ZIP] Skipped PNG rendering (Modality is not US).")
  elseif totalPngs == 0 then
    print("[FLAT-ZIP] No PNGs rendered (US modality but zero frames/images?).")
  end

  -- Final ZIP path (flat)
  local flatZip = seriesFolder .. "/" .. seriesUID .. "_" .. timestamp .. ".zip"

  -- Zip the *contents* of the workspace so entries are top-level
  os.execute('cd ' .. string.format("%q", work) ..
             ' && zip -r -q -D -X ' .. string.format("%q", flatZip) .. ' .')

  -- Clean up workspace
  os.execute('rm -rf ' .. string.format("%q", work))

  print(("Created FLAT ZIP with %d DICOM(s) and %d PNG(s): %s")
        :format(totalDcMs, totalPngs, flatZip))
  return flatZip, totalDcMs, totalPngs
end


-- Called when a DICOM series becomes stable
function OnStableSeries(seriesId, tags)
  -- Get shared tags for the series
  local shared = ParseJson(RestApiGet('/series/' .. seriesId .. '/shared-tags?simplify'))
  local accession = shared.AccessionNumber or ""
  local studyUID  = shared.StudyInstanceUID or ""
  local seriesUID = shared.SeriesInstanceUID or ""

  -- Determine if this series is Ultrasound
  -- Prefer Series-level Modality; fall back to per-instance check if missing.
  local modality = shared.Modality or ""
  local isUltrasound = (tostring(modality):upper() == "US")

  -- If Modality is absent, peek at the first instance's Modality
  if modality == "" then
    local insts = ParseJson(RestApiGet('/series/' .. seriesId .. '/instances?simplify')) or {}
    if type(insts) == "table" and #insts > 0 then
      local firstId = (type(insts[1]) == "string") and insts[1]
                      or (type(insts[1]) == "table" and (insts[1].ID or insts[1].Id or insts[1].id or insts[1]["ID"] or insts[1]["Id"] or insts[1]["id"]))
      if firstId then
        local itags = ParseJson(RestApiGet('/instances/' .. firstId .. '/tags?simplify')) or {}
        modality = itags.Modality or ""
        isUltrasound = (tostring(modality):upper() == "US")
      end
    end
  end

  print(('Stable series=%s  Accession=%s  StudyUID=%s  Modality=%s  US=%s')
        :format(seriesUID, accession, studyUID, tostring(modality), tostring(isUltrasound)))

  local timestamp = GetTimestamp()
  local seriesFolder = exportFolder .. "/" .. seriesUID
  os.execute("mkdir -p " .. seriesFolder)

  -- Make one flat ZIP containing DICOMs always, PNGs only for US
  local flatZipPath, dcmCount, pngCount =
    CreateFlatZipWithDcmAndPng(seriesId, seriesFolder, seriesUID, timestamp, isUltrasound)

  if flatZipPath == nil then
    print("No files were archived for series: " .. tostring(seriesId))
    return
  end

  print("Exported mixed archive to: " .. flatZipPath)

  -- Notify
  local stableSeriesPart = {
    event = "OnStableSeries",
    seriesId = seriesUID,
    studyId  = studyUID,
    timestamp = timestamp,
    zipPath = flatZipPath,
    seriesFolder = seriesFolder,
    exportFolder = exportFolder,
    accessionNo = accession,
    modality = modality,
    retries = 0
  }

  -- Build worklist part (attempt to populate sensible fields from study/series tags)
  local worklist = {}

  -- Try study-level tags for extra info
  local studyTags = {}
  if studyUID and studyUID ~= "" then
    local ok, sTags = pcall(function() return ParseJson(RestApiGet('/studies/' .. studyUID .. '/tags?simplify')) end)
    if ok and type(sTags) == "table" then
      studyTags = sTags
    end
  end

  -- numberOfSeries: count series in the study (best effort)
  local numberOfSeries = ""
  if studyUID and studyUID ~= "" then
    local ok, sSeries = pcall(function() return ParseJson(RestApiGet('/studies/' .. studyUID .. '/series?simplify')) end)
    if ok and type(sSeries) == "table" then
      numberOfSeries = tostring(#sSeries)
    end
  end

  -- numberOfImages: count instances in this series (best effort)
  local numberOfImages = ""
  local okInsts, insts = pcall(function() return ParseJson(RestApiGet('/series/' .. seriesId .. '/instances?simplify')) end)
  if okInsts and type(insts) == "table" then
    numberOfImages = tostring(#insts)
  end

  worklist.patientID = shared.PatientID or studyTags.PatientID or ""
  worklist.patientName = shared.PatientName or studyTags.PatientName or ""
  worklist.patientSex = shared.PatientSex or studyTags.PatientSex or ""
  worklist.studyDate = shared.StudyDate or studyTags.StudyDate or nil
  worklist.studyNumber = shared.StudyID or studyTags.StudyID or ""
  worklist.studyDescription = shared.StudyDescription or studyTags.StudyDescription or ""
  worklist.modality = modality or ""
  worklist.anatomy = "" -- not typically present in tags; leave blank
  worklist.referringPhysician = studyTags.ReferringPhysicianName or shared.ReferringPhysicianName or studyTags.ReferringPhysician or ""
  worklist.reportingDoctor = "" -- not available; leave blank
  worklist.patientAge = studyTags.PatientAge or shared.PatientAge or ""
  worklist.studyUUID = studyUID or ""
  worklist.numberOfSeries = numberOfSeries
  worklist.numberOfImages = numberOfImages
  worklist.ascensionNumber = accession
  worklist.institutionName = shared.InstitutionName or studyTags.InstitutionName or ""
  worklist.institutionAddress = ""

  -- Combined payload: { stableSeries: ..., worklist: ... }
  local payload = {
    stableSeries = stableSeriesPart,
    worklist = worklist,
  }

  -- Send combined payload (controller expects CombinedPayload)
  notifyWebhook("OnStableSeries", payload)
end