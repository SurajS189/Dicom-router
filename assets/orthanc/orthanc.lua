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
 
-- No shell: this script never runs a command. Zips come from Orthanc's own archive API.
-- DICOM UIDs are digits and dots, max 64 chars. Anything else never reaches a path.
local function isValidUid(uid)
  return type(uid) == "string" and #uid > 0 and #uid <= 64 and uid:match("^[0-9%.]+$") ~= nil
end

local function writeFile(path, bytes)
  local fh = assert(io.open(path, "wb"))
  fh:write(bytes)
  fh:close()
end

-- Zip the given Orthanc instance IDs. Returns true on success.
local function createArchive(instanceIds, outZip)
  local bytes = RestApiPost('/tools/create-archive', DumpJson({ Resources = instanceIds }, true))
  if bytes == nil or #bytes == 0 then return false end
  writeFile(outZip, bytes)
  return true
end
-- ===== end OS utilities =====

-- To get the export path and webhookurl from Orthanc config file
local luaConfig = (GetOrthancConfiguration()["LuaScriptsVariables"] or {})
local exportFolder = luaConfig["OrthancSeriesExportFolder"]
local WEBHOOK_URL = luaConfig["RouterStableSeriesURL"]
-- R-04 (R1-5812): the router refuses webhook calls without this key (X-API-Key).
local WEBHOOK_KEY = luaConfig["RouterWebhookKey"] or ""
-- Kept from release: PNG flag stays opt-in config; SR-only skips the image export.
local PNG_ENABLED = (luaConfig["EnablePngConversion"] == true
                     or luaConfig["EnablePngConversion"] == "true")
local SR_ONLY = luaConfig["RouterCloudUploadMode"] == "sr-only"

if exportFolder == nil then
  error("OrthancSeriesExportFolder is not defined in LuaScriptsVariables")
end

-- R-01 (R1-5801): refuse an instance with a malformed Study, Series or SOP Instance UID before Orthanc
-- stores it. Runs for C-STORE, REST and every other way an instance arrives.
-- Raising an error (not returning false) is deliberate: Orthanc 1.12.8 reports a filtered-out instance as
-- success, while an error makes the sender see a failure (C-STORE 0xA700, REST 500). Nothing is stored.
-- The export-time checks below stay as a second line of defence.
function ReceivedInstanceFilter(dicom, origin, info)
  if isValidUid(dicom.StudyInstanceUID) and isValidUid(dicom.SeriesInstanceUID) and isValidUid(dicom.SOPInstanceUID) then
    return true
  end
  print("ReceivedInstanceFilter: rejected instance with an invalid Study/Series/SOP Instance UID from " .. tostring(origin and origin.RequestOrigin))
  error("Invalid Study/Series/SOP Instance UID: digits and dots only, max 64 characters")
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
    { ["Content-Type"] = "application/json", ["X-API-Key"] = WEBHOOK_KEY }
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

-- Create a ZIP containing a single DICOM instance (SR case), flat in the export folder
local function CreateSingleSRZip(instanceId, exportFolder, timestamp)
  local tags = ParseJson(RestApiGet('/instances/' .. instanceId .. '/tags?simplify'))
  local seriesUID = tags.SeriesInstanceUID or ""
  local studyUID = tags.StudyInstanceUID or ""
  local sopUID = tags.SOPInstanceUID or ""

  if not isValidUid(seriesUID) or not isValidUid(studyUID) or not isValidUid(sopUID) then
    print("[SR] Rejected instance " .. tostring(instanceId) .. ": invalid UID")
    return nil
  end

  local zipPath = join(exportFolder, seriesUID .. "_" .. timestamp .. ".zip")
  if not createArchive({ instanceId }, zipPath) then
    print("[ZIP] ERROR: Failed to archive SR instance " .. tostring(instanceId))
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

    local zipPath, seriesFolder
    local studyUID, seriesUID = itags.StudyInstanceUID, itags.SeriesInstanceUID
    if not SR_ONLY then
      zipPath, studyUID, seriesUID = CreateSingleSRZip(iid, exportFolder, timestamp)
      if not zipPath then return end
      seriesFolder = exportFolder
      print("SR Export ZIP created: " .. tostring(zipPath))
    end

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
  -- Second layer behind ReceivedInstanceFilter: never send an unvalidated UID to the router (R1-5801).
  if not isValidUid(seriesId) or not isValidUid(itags.StudyInstanceUID) then
    print("OnStoredInstance: rejected invalid Study/Series Instance UID for instance " .. iid)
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
-- Zip every non-SR instance of the series (SR is exported separately). Ultrasound PNGs are not
-- exported here. Ris-pacs ingestion (R1-5973) renders them and must ship with or before this
-- change, or Ultrasound print images and the PNDT form lose their images. The recipient itself
-- does not need them (confirmed by Suraj).
local function CreateSeriesZip(seriesId, exportFolder, seriesUID, timestamp, isUltrasound)
  local instances = ParseJson(RestApiGet('/series/' .. seriesId .. '/instances?simplify'))
  if type(instances) ~= "table" or #instances == 0 then
    print("[ZIP] No instances found for series " .. tostring(seriesId))
    return nil
  end

  local ids = {}
  for _, item in ipairs(instances) do
    local iid = (type(item) == "string") and item
                or (type(item) == "table" and (item.ID or item.Id or item.id))
    if iid then
      local itags = ParseJson(RestApiGet('/instances/' .. iid .. '/tags?simplify'))
      if isStructuredReport(itags) then
        print("[ZIP] Skipping SR instance (exported separately)")
      else
        ids[#ids + 1] = iid
      end
    end
  end

  if #ids == 0 then
    print("[ZIP] No DICOMs to export for series " .. tostring(seriesId))
    return nil
  end

  local zipPath = join(exportFolder, seriesUID .. "_" .. timestamp .. ".zip")
  if not createArchive(ids, zipPath) then
    print("[ZIP] ERROR: Failed to create ZIP at " .. zipPath)
    return nil
  end

  print(("Created ZIP with %d DICOM(s): %s"):format(#ids, zipPath))
  return zipPath, #ids, 0, isUltrasound and 1 or 0
end


-- Called when a DICOM series becomes stable
function OnStableSeries(seriesId, tags)
  -- Get shared tags for the series
  local shared = ParseJson(RestApiGet('/series/' .. seriesId .. '/shared-tags?simplify'))
  local accession = shared.AccessionNumber or ""
  local studyUID  = shared.StudyInstanceUID or ""
  local seriesUID = shared.SeriesInstanceUID or ""

  if not isValidUid(seriesUID) or not isValidUid(studyUID) then
    print("OnStableSeries: rejected invalid Study/Series Instance UID for series " .. tostring(seriesId))
    return
  end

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
  local flatZipPath, seriesFolder
  local priority = 0
  if not SR_ONLY then
    seriesFolder = exportFolder
    if PNG_ENABLED and isUltrasound then
      print("WARN: EnablePngConversion is set, but the no-shell export cannot add PNGs to the ZIP (R1-5973).")
    end

    -- One ZIP of the series DICOMs; priority 1 for US, 0 otherwise
    local dcmCount, pngCount
    flatZipPath, dcmCount, pngCount, priority =
      CreateSeriesZip(seriesId, exportFolder, seriesUID, timestamp, isUltrasound)

    if flatZipPath == nil then
      print("No files were archived for series: " .. tostring(seriesId))
      return
    end

    print("Exported mixed archive to: " .. flatZipPath)
  end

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
    imagePush = not SR_ONLY,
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