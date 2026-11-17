-- OnStableSeriesExport.lua  (Windows + Linux compatible)
 
-- ===== OS utilities =====
local IS_WINDOWS = (package.config:sub(1,1) == "\\")
local SEP = IS_WINDOWS and "\\" or "/"
 
local function join(...)
  local parts = {...}
  if #parts == 0 then return "" end
 
  -- Keep the first part's leading separators (absolute paths) intact
  local first = tostring(parts[1] or "")
  -- Always strip trailing separators from the first part
  first = first:gsub(SEP.."+$", "")
  parts[1] = first
 
  -- For subsequent parts: strip both leading and trailing separators
  for i = 2, #parts do
    local p = tostring(parts[i] or "")
    p = p:gsub("^"..SEP.."+", ""):gsub(SEP.."+$", "")
    parts[i] = p
  end
 
  -- Join with the platform separator
  return table.concat(parts, SEP)
end
 
-- Command quoting for cmd/bash (VAPT Nov-26 R-01, R1-5801).
-- On Windows, inside double quotes cmd.exe still expands %VAR% and a double quote ends the argument,
-- so a value holding either is refused instead of "escaped" with POSIX-style backslashes.
-- Every value that reaches this function is also validated before use (see is_valid_uid and
-- is_safe_configured_path below); this is the last line of defence, not the only one.
local function has_control_chars(value)
  for i = 1, #value do
    if value:byte(i) < 32 then return true end
  end
  return false
end

local function q(s)
  s = tostring(s or "")
  if has_control_chars(s) then
    error("refusing to build a command from a value with control characters")
  end
  if IS_WINDOWS then
    if s:find('["%%]') then
      error("refusing to build a command from a value containing a double quote or percent sign")
    end
    return '"' .. s .. '"'
  else
    -- Prefer single quotes, escape embedded single quotes
    return "'" .. s:gsub("'", [['"'"']]) .. "'"
  end
end

-- DICOM UI value (PS3.5 6.2): components of digits separated by single dots, at most 64 characters.
-- Series, study and SOP instance UIDs come from the sender, so nothing else may become a folder or file name.
local function is_valid_uid(value)
  return type(value) == "string"
    and #value >= 1 and #value <= 64
    and value:match("^%d+[%d%.]*$") ~= nil
    and value:find("%.%.") == nil
    and value:sub(-1) ~= "."
end

-- A folder from the operator's own configuration: anything but characters that would break out of a quoted argument.
local function is_safe_configured_path(value)
  return type(value) == "string" and #value > 0 and not has_control_chars(value) and value:find('["%%]') == nil
end

-- PowerShell-safe string literal with double quotes escaped
local function q_ps(s)
  s = tostring(s or "")
  s = s:gsub('"', '\\"')
  return '"' .. s .. '"'
end
 
local function mkdir_p(path)
  if IS_WINDOWS then
    -- Windows mkdir creates intermediate dirs by default
    return os.execute("mkdir " .. q(path))
  else
    return os.execute("mkdir -p " .. q(path))
  end
end
 
local function remove_tree(path)
  if IS_WINDOWS then
    return os.execute("rmdir /S /Q " .. q(path))
  else
    return os.execute("rm -rf " .. q(path))
  end
end
 
local function zip_dir_contents(srcDir, outZip)
  if IS_WINDOWS then
    -- tar.exe with -a (creates .zip)
    local tarCmd = 'tar -a -c -f ' .. q(outZip) .. ' -C ' .. q(srcDir) .. ' .'
    return os.execute(tarCmd)
  else
    -- Standard zip on Linux
    local zipCmd = 'cd ' .. q(srcDir) ..
                   ' && zip -r -q -D -X ' .. q(outZip) .. ' .'
    return os.execute(zipCmd)
  end
end

local function zip_single_file(baseDir, filename, outZip)
  if IS_WINDOWS then
    -- tar.exe needs to run from the base directory
    local cmd = 'tar -a -c -f '
      .. q(outZip)
      .. ' -C '
      .. q(baseDir)
      .. ' '
      .. q(filename)
    return os.execute(cmd)
  else
    local cmd = 'cd '
      .. q(baseDir)
      .. ' && zip -q -D -X '
      .. q(outZip)
      .. ' '
      .. q(filename)
    return os.execute(cmd)
  end
end
-- ===== end OS utilities =====

-- To get the export path and webhookurl from Orthanc config file
local luaConfig = (GetOrthancConfiguration()["LuaScriptsVariables"] or {})
local exportFolder = luaConfig["OrthancSeriesExportFolder"]
local WEBHOOK_URL = luaConfig["RouterStableSeriesURL"]

if exportFolder ~= nil then
  if not is_safe_configured_path(exportFolder) then
    error("OrthancSeriesExportFolder contains characters that are not allowed (double quote, percent sign or control character)")
  end
  mkdir_p(exportFolder)
else
  error("OrthancSeriesExportFolder is not defined in LuaScriptsVariables")
end


-- Generic notifier using HttpPost for external URLs
local function notifyWebhook(eventName, payloadTable)
  -- keepStrings=true: without it DumpJson turns numeric-looking strings into
  -- JSON numbers, so a zero-padded PatientID such as "02020095" is sent as
  -- 2020095 and no longer matches the identifier on the images.
  local jsonPayload = DumpJson(payloadTable, true)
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


----------------------------------------------------------------
-- Ingest filter (VAPT Nov-26 R-01, R1-5801): refuse instances whose UIDs are not valid DICOM UI values.
-- Runs for C-STORE and for REST uploads; a false return makes Orthanc reject the instance with an error status.
-- A UID that is absent is left to the existing fallbacks; one that is present must be well formed.
----------------------------------------------------------------
function ReceivedInstanceFilter(dicom, origin, info)
  for _, tag in ipairs({ "StudyInstanceUID", "SeriesInstanceUID", "SOPInstanceUID" }) do
    local value = dicom and dicom[tag]
    if value ~= nil and not is_valid_uid(value) then
      print("ReceivedInstanceFilter: rejected instance, invalid " .. tag .. " (" .. tostring(#tostring(value)) .. " characters)")
      return false
    end
  end
  return true
end

-- Defence in depth: the UIDs used below are checked again, so a value that bypassed the filter
-- (for example an instance stored before this script was installed) never reaches a path or a command.
local function require_uid(value, name)
  if not is_valid_uid(value) then
    error("invalid " .. name .. " in stored instance; not exporting")
  end
  return value
end

-- A SOP instance UID, or Orthanc's own instance id (hex and hyphens) when the instance has none.
local function require_sop_name(value, name)
  if type(value) == "string" and #value <= 64 and value:match("^[0-9a-fA-F%-]+$") then
    return value
  end
  return require_uid(value, name)
end

-- Get current timestamp
local function GetTimestamp()
  return os.date("%Y%m%d_%H%M%S")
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
-- Recursively search SR content tree for referenced SOP Instance UID
----------------------------------------------------------------
local function findReferencedSOPInstanceUID(node)
  if type(node) ~= "table" then
    return nil
  end

  ----------------------------------------------------------------
  -- Direct ReferencedSOPSequence
  ----------------------------------------------------------------
  local refSeq = node.ReferencedSOPSequence

  if type(refSeq) == "table" then
    for _, item in ipairs(refSeq) do
      if type(item) == "table" and item.ReferencedSOPInstanceUID then
        return item.ReferencedSOPInstanceUID
      end
    end
  end

  ----------------------------------------------------------------
  -- ReferencedInstanceSequence
  ----------------------------------------------------------------
  local refInstanceSeq = node.ReferencedInstanceSequence

  if type(refInstanceSeq) == "table" then
    for _, item in ipairs(refInstanceSeq) do
      if type(item) == "table" and item.ReferencedSOPInstanceUID then
        return item.ReferencedSOPInstanceUID
      end
    end
  end

  ----------------------------------------------------------------
  -- SourceImageSequence
  ----------------------------------------------------------------
  local sourceImageSeq = node.SourceImageSequence

  if type(sourceImageSeq) == "table" then
    for _, item in ipairs(sourceImageSeq) do
      if type(item) == "table" and item.ReferencedSOPInstanceUID then
        return item.ReferencedSOPInstanceUID
      end
    end
  end

  ----------------------------------------------------------------
  -- Traverse SR content tree recursively
  -- (Basic SR, Enhanced SR, Comprehensive SR)
  ----------------------------------------------------------------
  local contentSeq = node.ContentSequence

  if type(contentSeq) == "table" then
    for _, item in ipairs(contentSeq) do
      local uid = findReferencedSOPInstanceUID(item)
      if uid then return uid end
    end
  end

  ----------------------------------------------------------------
  -- Comprehensive SR evidence references
  ----------------------------------------------------------------
  local evidenceSeq = node.CurrentRequestedProcedureEvidenceSequence

  if type(evidenceSeq) == "table" then
    for _, evidenceItem in ipairs(evidenceSeq) do
      local seriesSeq = type(evidenceItem) == "table" and evidenceItem.ReferencedSeriesSequence
      if type(seriesSeq) == "table" then
        for _, seriesItem in ipairs(seriesSeq) do
          local uid = findReferencedSOPInstanceUID(seriesItem)
          if uid then return uid end
        end
      end
    end
  end

  return nil
end

----------------------------------------------------------------
-- Helper: Extract modality referenced by an SR instance
----------------------------------------------------------------
local function getReferencedModality(srInstanceId)

  ----------------------------------------------------------------
  -- Load SR simplified tags
  ----------------------------------------------------------------
  local ok, srTags = pcall(function()
    return ParseJson(
      RestApiGet('/instances/' .. srInstanceId .. '/simplified-tags')
    )
  end)

  if not ok or not srTags then
    return ""
  end

  ----------------------------------------------------------------
  -- Find referenced SOP Instance UID recursively
  ----------------------------------------------------------------
  local refSOPInstanceUID = findReferencedSOPInstanceUID(srTags)

  if not refSOPInstanceUID then
    return ""
  end

  ----------------------------------------------------------------
  -- Find referenced instance in Orthanc
  ----------------------------------------------------------------
  local searchOk, result = pcall(function()
    return ParseJson(
      RestApiPost('/tools/find', DumpJson({
        Level = "Instance",
        Query = {
          SOPInstanceUID = refSOPInstanceUID
        }
      }))
    )
  end)

  if not searchOk
      or type(result) ~= "table"
      or #result == 0 then
    return ""
  end

  local referencedOrthancId = result[1]

  ----------------------------------------------------------------
  -- Load referenced instance tags
  ----------------------------------------------------------------
  local refOk, refTags = pcall(function()
    return ParseJson(
      RestApiGet('/instances/' .. referencedOrthancId .. '/simplified-tags')
    )
  end)

  if not refOk or not refTags then
    return ""
  end

  ----------------------------------------------------------------
  -- Return modality
  ----------------------------------------------------------------
  if refTags.Modality then
    return tostring(refTags.Modality):upper()
  end

  return ""
end

-- Create a quick ZIP containing a single DICOM instance (SR case)
local function CreateSingleSRZip(instanceId, exportFolder, timestamp)
  local tags = ParseJson(RestApiGet('/instances/' .. instanceId .. '/tags?simplify'))
  local sop = require_sop_name(tags.SOPInstanceUID or instanceId, "SOPInstanceUID")
  local seriesUID = tags.SeriesInstanceUID and require_uid(tags.SeriesInstanceUID, "SeriesInstanceUID") or "UNKNOWN_SERIES"
  local studyUID = tags.StudyInstanceUID and require_uid(tags.StudyInstanceUID, "StudyInstanceUID") or "UNKNOWN_STUDY"

  local seriesFolder = join(exportFolder, seriesUID)
  mkdir_p(seriesFolder)

  -- prefix SR_ to the exported file name
  local filename = "SR_" .. sop .. ".dcm"
  local dcmPath = join(seriesFolder, filename)

  local dcmBytes = RestApiGet('/instances/' .. instanceId .. '/file')

  local fh = assert(io.open(dcmPath, "wb"))
  fh:write(dcmBytes)
  fh:close()

  local zipPath = join(seriesFolder, seriesUID .. "_" .. timestamp .. ".zip")

  local ok = zip_single_file(seriesFolder, filename, zipPath)
  
  if not ok then
    print("[ZIP] ERROR: Failed to zip file: " .. filename)
    return nil
  end

  return zipPath, studyUID, seriesUID
end

-- Triggered when a new DICOM instance is stored
function OnStoredInstance(instanceId, tags, metadata, origin)
  local iid = tostring(instanceId or "<nil>")
  print("OnStoredInstance triggered for InstanceID: " .. iid)

  -- Load full tags to detect SR
  local itags = ParseJson(RestApiGet('/instances/' .. iid .. '/tags?simplify'))
  if not itags then return end

  if isStructuredReport(itags) then
    print("SR instance detected. Immediate export trigger.")

    local timestamp = GetTimestamp()

    -- Create SR-only ZIP
    local zipPath, studyUID, seriesUID =
      CreateSingleSRZip(iid, exportFolder, timestamp)

    if not zipPath then return end

    local seriesFolder = join(exportFolder, seriesUID)

    print("SR Export ZIP created: " .. tostring(zipPath))

    -- Get the modality of the referenced instance
    local refModality = getReferencedModality(iid)

    -- Use referenced modality if available, otherwise fallback to SR
    local finalModality = (refModality ~= nil and refModality ~= "") and refModality or "SR"

    -- Build webhook payload
    local payload = {
      event = "OnStoredInstance",
      stableSeries = {
        seriesId = seriesUID,
        studyId = studyUID,
        timestamp = timestamp,
        zipPath = zipPath,
        seriesFolder = seriesFolder,
        exportFolder = exportFolder,
        modality = finalModality,
        retries = 0,
        priority = 2,
        imagePush = true,
      },
      worklist = {
        patientID = itags.PatientID or "",
        patientName = itags.PatientName or "",
        patientSex = itags.PatientSex or "",
        studyDate = itags.StudyDate or "",
        studyNumber = itags.StudyID or "",
        studyDescription = itags.StudyDescription or "",
        modality = finalModality,
        anatomy = "",
        referringPhysician = itags.ReferringPhysicianName or "",
        reportingDoctor = "",
        patientAge = itags.PatientAge or "",
        studyUUID = studyUID or "",
        numberOfSeries = "",
        numberOfImages = "1",
        ascensionNumber = itags.AccessionNumber or "",
        institutionName = itags.InstitutionName or "",
        institutionAddress = "",
      }
    }

    -- Send notification
    notifyWebhook("OnStoredInstance", payload)

    return  -- Important: DO NOT continue to normal processing
  end

  local seriesId = itags.SeriesInstanceUID or ""
  if seriesId == "" then
    print("OnStoredInstance: SeriesInstanceUID not found in tags. Skipping.")
    return
  end
  seenSeries = seenSeries or {}
  if seenSeries[seriesId] then
    print("OnStoredInstance: Series " .. seriesId .. " already processed. Skipping.")
    return
  end

  local seriesUID = itags.SeriesInstanceUID or "UNKNOWN_SERIES"
  local studyUID = itags.StudyInstanceUID or "UNKNOWN_STUDY"
  local modality = itags.Modality or ""

  local payload = {
    event = "OnStoredInstance",
    stableSeries = {
      seriesId = seriesUID,
      studyId = studyUID,
      timestamp = GetTimestamp(),
      modality = modality,
      retries = 0,
      priority = 3,
      imagePush = false,
    },
    worklist = {
      patientID = itags.PatientID or "",
      patientName = itags.PatientName or "",
      patientSex = itags.PatientSex or "",
      studyDate = itags.StudyDate or "",
      studyNumber = itags.StudyID or "",
      studyDescription = itags.StudyDescription or "",
      modality = modality,
      anatomy = "",
      referringPhysician = itags.ReferringPhysicianName or "",
      reportingDoctor = "",
      patientAge = itags.PatientAge or "",
      studyUUID = studyUID or "",
      numberOfSeries = "",
      numberOfImages = "1",
      ascensionNumber = itags.AccessionNumber or "",
      institutionName = itags.InstitutionName or "",
      institutionAddress = "",
    }
  }
  -- Mark this series as seen to avoid duplicate notifications
  seenSeries[seriesId] = true
  -- Send notification
  notifyWebhook("OnStoredInstance", payload)
  return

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
  local work = join(seriesFolder, "flat_" .. timestamp)
  mkdir_p(work)

  -- List all instances in the series
  local instances = ParseJson(RestApiGet('/series/' .. seriesId .. '/instances?simplify'))
  if type(instances) ~= "table" or #instances == 0 then
    print("[FLAT-ZIP] No instances found (or unexpected response) for series " .. tostring(seriesId))
    return nil, 0, 0
  end

  local totalPngs, totalDcMs = 0, 0
  local priority = 0

  for _, item in ipairs(instances) do
    local iid = toInstanceId(item)
    if not iid then
      print("[FLAT-ZIP] WARN: Could not resolve instance ID from element: " .. DumpJson(item, true))
    else
      -- Read tags to get SOPInstanceUID and number of frames
      local itags = ParseJson(RestApiGet('/instances/' .. iid .. '/tags?simplify'))
      local sop   = require_sop_name(itags.SOPInstanceUID or iid, "SOPInstanceUID")
      local nframes = tonumber(itags.NumberOfFrames or "1") or 1

      local instanceIsSR = isStructuredReport(itags)
      if instanceIsSR then
        print("[FLAT-ZIP] Skipping SR instance (exported separately)")
      else
        -- 1) Always write the original DICOM
        local dcmBytes = RestApiGet('/instances/' .. iid .. '/file')
        do
          local out = join(work, sop .. ".dcm")
          local fh = assert(io.open(out, "wb"))
          fh:write(dcmBytes)
          fh:close()
          totalDcMs = totalDcMs + 1
        end

        -- 2) PNGs only for Ultrasound (US)
        if isUltrasound and (not instanceIsSR) then
          priority = 1
          if nframes > 1 then
            for f = 0, nframes - 1 do
              local png = RestApiGet('/instances/' .. iid .. '/frames/' .. f .. '/rendered?accept=png')
              if png ~= nil then
                local out = join(work, string.format("%s_frame%04d.png", sop, f))
                local fh = assert(io.open(out, "wb"))
                fh:write(png)
                fh:close()
                totalPngs = totalPngs + 1
              end
            end
          else
            local png = RestApiGet('/instances/' .. iid .. '/rendered?accept=png')
            if png ~= nil then
              local out = join(work, sop .. ".png")
              local fh = assert(io.open(out, "wb"))
              fh:write(png)
              fh:close()
              totalPngs = totalPngs + 1
            end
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
  local flatZip = join(seriesFolder, seriesUID .. "_" .. timestamp .. ".zip")

  -- Zip the *contents* of the workspace so entries are top-level
  local zOk = zip_dir_contents(work, flatZip)
  if not zOk then
    print("[FLAT-ZIP] ERROR: Failed to create ZIP at " .. flatZip)
    remove_tree(work) -- still try to clean
    return nil, totalDcMs, totalPngs
  end

  -- Clean up workspace
  remove_tree(work)

  print(("Created FLAT ZIP with %d DICOM(s) and %d PNG(s): %s")
        :format(totalDcMs, totalPngs, flatZip))
  return flatZip, totalDcMs, totalPngs, priority
end


-- Called when a DICOM series becomes stable
function OnStableSeries(seriesId, tags)
  -- Get shared tags for the series
  local shared = ParseJson(RestApiGet('/series/' .. seriesId .. '/shared-tags?simplify'))
  local accession = shared.AccessionNumber or ""
  local studyUID  = shared.StudyInstanceUID or ""
  local seriesUID = shared.SeriesInstanceUID or ""
  -- A series folder name is built from these; refuse anything that is not a DICOM UID (R-01, R1-5801).
  if studyUID ~= "" then require_uid(studyUID, "StudyInstanceUID") end
  require_uid(seriesUID, "SeriesInstanceUID")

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

  -- Detect if the entire series is SR only
  local instances = ParseJson(RestApiGet('/series/' .. seriesId .. '/instances?simplify')) or {}
  local allSR = true

  for _, item in ipairs(instances) do
    local iid = (type(item) == "string") and item
                or (type(item) == "table" and (item.ID or item.Id or item.id))
    if iid then
      local itags = ParseJson(RestApiGet('/instances/' .. iid .. '/tags?simplify'))
      if not isStructuredReport(itags) then
        allSR = false
        break
      end
    end
  end

  if allSR then
    print("OnStableSeries: Pure SR-only series detected → skipping (already exported in OnStoredInstance).")
    return
  end

  print(('Stable series=%s  Accession=%s  StudyUID=%s  Modality=%s  US=%s')
        :format(seriesUID, accession, studyUID, tostring(modality), tostring(isUltrasound)))

  local timestamp = GetTimestamp()
  local seriesFolder = join(exportFolder, seriesUID)
  mkdir_p(seriesFolder)

  -- Make one flat ZIP containing DICOMs always, PNGs only for US
  -- priority: 2 = SR, 1 = US with PNGs, 0 = others
  local flatZipPath, dcmCount, pngCount, priority =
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
    retries = 0,
    priority = priority,
    imagePush = true,
  }

  -- Build worklist part (attempt to populate sensible fields from study/series tags)
  local worklist = {}

  -- Try study-level tags for extra info
  local studyTags = {}
  if studyUID and studyUID ~= "" then
    print(studyUID .. ": StudyUID.")
    local ok, sTags = pcall(function() return ParseJson(RestApiGet('/studies/' .. studyUID .. '/tags', { simplify = 'true' })) end)
    if ok and type(sTags) == "table" then
      studyTags = sTags
    end
  end

  -- numberOfSeries: count series in the study (best effort)
  local numberOfSeries = ""
  if studyUID and studyUID ~= "" then
    local ok, sSeries = pcall(function() return ParseJson(RestApiGet('/studies/' .. studyUID .. '/series', { simplify = 'true' })) end)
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
  worklist.referringPhysician = shared.ReferringPhysicianName or studyTags.ReferringPhysician or ""
  worklist.reportingDoctor = "" -- not available; leave blank
  worklist.patientAge = shared.PatientAge or studyTags.PatientAge or ""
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