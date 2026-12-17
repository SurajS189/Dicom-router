# ixc-dicom-router-app

`ixc-dicom-router-app` is a Node.js-based integration service designed to handle healthcare data communication. It supports:

- HL7 message ingestion and processing
- FHIR resource management
- Orthanc PACS integration for DICOM modality pushes

> Built to streamline interoperability between hospital systems, EMRs, imaging modalities, and backend services.

## Table of Contents

- [Features](#features)
- [Architecture Overview](#architecture-overview)
- [Prerequisites](#Prerequisites)
- [Installation](#Installation)
- [Configuration](#Configuration)
- [Usage](#usage)
- [HL7 Message Handler](#hl7-message-handler)
- [FHIR Message Handler](#fhir-message-handler)
- [Orthanc Integration](#orthanc-integration)
- [Troubleshooting](#troubleshooting)
- [License](#License)

## Features

- Robust HL7 message handling (version 2.6)
- Support for FHIR resource processing (version r4)
- Persistent storage of message data for audit and processing
- Orthanc integration for DICOM modality push events
- Console logging with formatting in local development
- Environment-based configuration

## Architecture Overview

This application manages the flow of orders, DICOM images, and reports between external systems (HIS/RIS), imaging devices, Orthanc, and S3 storage.

```text
         ┌──────────────┐
         │  HIS / RIS   │
         └────┬──▲──────┘
              │  │
    (1. HL7/FHIR Orders)
              │  │
              ▼  │
     ┌────────────────────┐
     │  IXC-DICOM-ROUTER  │
     │  (Integration Core)│
     └────┬────┬───────▲──┘
          │    │       │
          │    │       │ (6. HL7/FHIR Report Delivery)
          │    │       │
          │    ▼       │
 (2. MWL) │         [S3 Storage]
          │             ▲
          ▼             │
     ┌────────┐         │
     │Modality│─────────┘
     └──┬──▲──┘
        │  │
(3. Scan)  │
        │  │
        ▼  │
    ┌──────────┐
    │ Orthanc  │
    └────┬─────┘
         │
(4. Push Image Metadata via Webhook)
         │
         ▼
┌────────────────────┐
│  IXC-DICOM-ROUTER  │
│ (DICOM Handler)    │
└────────┬───────────┘
         │
 (5. Upload DICOM to S3)
         │
         ▼
      [ S3 Storage ]
         ▲
         │
 (6a. Report is generated and stored externally in S3)
         │
         ▼
 (6b. Report is then sent to HIS/RIS via HL7 or FHIR)

```

## Prerequisites

Before you begin, ensure you have met the following requirements:

- [Node.js](https://nodejs.org/) (v20.15.1 or later)
- [npm](https://www.npmjs.com/) (v10.7.0 or later)
- [ixc-worklist-function](https://github.com/InnovXcare/ixc-worklist-function#) (for local development)
- Orthanc (configured to send events to this service)

## Installation

1. **Clone the repository:**

   ```bash
   git clone https://github.com/InnovXcare/ixc-dicom-router-app.git
   ```

2. **Navigate to the project directory:**

   ```bash
   cd ixc-dicom-router-app
   ```

3. **Install dependencies:**
   This project leverages npm workspaces, hence run
   ```bash
   npm install
   ```
   for installation of dependencies

## Configuration (.env)

**Secrets (R-09).** Credentials include `SERVER_API_USERNAME`, `SERVER_API_PASSWORD`, `ORTHANC_API_PASSWORD`,
`LABMAT_API_KEY`, `RADIO_DB_PASSWORD`, and the `PASSWORD` / `PASSPHRASE` / `TOKEN` / `STATIC_TOKEN` fields inside
`CONFIGURATION_SERVICE` sources and destinations. Type the plain value in `config.json` as before; on the next start the
router protects it and replaces the value in the file:
- **Windows:** `dpapi:<hex>`, protected with DPAPI for the LocalSystem service account on that machine. The tray and
  background service use the same account context to resolve it.
- **macOS:** the managed launchd daemon runs as `nobody`, which has no login Keychain. In that mode, values stay in
  `config.json` as plain text and a warning is logged; restrict read access to the config file. Keychain protection is
  available only when the router runs as a user with an accessible login Keychain.

When protection is available, the router keeps the plain value only in memory. To change a secret, replace its marker
with the new plain value. If a protected required value cannot be decrypted, startup fails with instructions to
re-enter it instead of continuing with an empty credential.

**Manager API key rollout.** Every FHIR request (port 3000) requires `X-API-Key`. The router checks it against
`MANAGER_API_KEY_HASH` (and `MANAGER_API_KEY_HASH_PREVIOUS` during a rotation). Without a configured hash every FHIR
request is refused with 401, so a site whose HIS calls FHIR must get its key and hash before upgrading. The
stable-series webhook on the manager API (`/orthanc-handler`, port 3500) is called only by the router's own Orthanc:
its Lua script sends the router's Orthanc API password as `X-API-Key`, so it needs no site setup. The test-only
`/orthanc-mwl` routes were removed.

**DICOM access preflight.** Before upgrading a site, confirm that `DICOM_MODALITIES` contains each modality and that
its configured AE title matches the modality's calling AE title. Orthanc now refuses to start with an empty modality
list because strict DICOM access would reject every incoming modality connection.

Update below values in ~/.spark-dicom-router/config.json for local development, sample CONFIGURATION_SERVICE is also added here

```

{
  "HL7_PORT": "2575",
  "FHIR_PORT": "3000",
  "ORTHANC_MANAGER_PORT": "3500",
  "SERVER_API_URL": "http://localhost:5005/local/dicom",
  "SERVER_API_USERNAME": "",
  "SERVER_API_PASSWORD": "",
  "ORTHANC_STATUS_URL": "http://127.0.0.1:8042",
  "ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN": "true",
  "ORTHANC_START_COMMAND_PATH": "/Folder/path/to/Orthanc-MacOS-25.6.4-stable/startOrthanc.command",
  "TOKEN_RETRY_COUNT": "3",
  "HTTP_PROXY": "",
  "HTTPS_PROXY": "",
  "LOG_MAX_FILE_AGE_DAYS": 7,
  "MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS": 5000,
  "CONFIGURATION_SERVICE": {
    "SOURCES": [
      {
        "UNIQUE_SOURCE_ID": "INNOVXCARE-RIS",
        "TYPE": "HL7",
        "IP": "192.168.1.2",
        "PORT": 64578,
        "SENDING_APPLICATION": "SENDER_QUERY_APP",
        "SENDING_FACILITY": "SENDER_QUERY_FACILITY",
        "FORWARD_IDS": []
      },
      {
        "UNIQUE_SOURCE_ID": "hl7_source_1",
        "TYPE": "HL7",
        "IP": "192.168.1.2",
        "PORT": 58822,
        "SENDING_APPLICATION": "SENDER_QUERY_APP",
        "SENDING_FACILITY": "SENDER_QUERY_FACILITY",
        "FORWARD_IDS": ["destid-1", "destid-2", "destid-3"]
      },
      {
        "UNIQUE_SOURCE_ID": "fhir_source_1",
        "TYPE": "FHIR",
        "API_URL": "https://example.com/sample-fhir-url",
        "META_SOURCE_DETAIL": "fhir-source-meta-sample",
        "FORWARD_IDS": []
      }
    ],
    "DESTINATIONS": [
      {
        "DEST_ID": "destid-1",
        "TYPE": "HL7",
        "IP": "192.168.1.2",
        "PORT": 64578,
        "RECEIVING_APPLICATION": "RECEIVER_APP",
        "RECEIVING_FACILITY": "RECEIVER_FACILITY"
      },
      {
        "DEST_ID": "destid-2",
        "TYPE": "FHIR",
        "API_URL": "https://example.com/sample-fhir-url"
      },
      {
        "DEST_ID": "destid-3",
        "TYPE": "DICOM_NODE",
        "IP": "192.168.1.2",
        "PORT": 4242,
        "AE_TITLE": "ORTHANC"
      }
    ]
  }
}

```

## Usage

To start the application, use:

```bash
yarn start
```

To run on local

```bash
yarn dev
```

## HL7 Message Handler

To run the test application:
  ```bash
  cd test
  cd hl7
  ```

Run test client:
  ```bash
  node client.js
  ```

## FHIR Message Handler

For Create Patient - [POST]

```http
  post /fhir/r4/patient
```

```body
  {
  "resourceType": "Patient",
  "identifier": [
    {
      "system": "https://uidai.gov.in",
      "value": "123456789012"
    }
  ],
  "name": [
    {
      "text": "John A Doe"
    }
  ],
  "telecom": [
    {
      "system": "phone",
      "value": "(555)123-4567"
    },
    {
      "system": "email",
      "value": "john.doe@example.com"
    }
  ],
  "gender": "male",
  "birthDate": "1980-01-01",
  "address": [
    {
      "text": "123 Main St, Metropolis, NY 10001"
    }
  ],
  "contact": [
    {
      "telecom": [
        {
          "system": "phone",
          "value": "(555)765-4321"
        }
      ],
      "relationship": [
        {
          "coding": [
            {
              "system": "http://terminology.hl7.org/CodeSystem/v2-0131",
              "code": "C",
              "display": "Emergency Contact"
            }
          ]
        }
      ]
    }
  ],
  "managingOrganization": {
    "reference": "Organization/2"
  }
}

```
You can download fhir schemas from respective urls:

#### 🔗 R4 Link: https://hl7.org/fhir/R4/downloads.html

#### 🔗 R5 Link: https://hl7.org/fhir/R5/downloads.html

Both these schemas are making use of json-schema-draft-06 which can be download from 'ajv' library.

## Orthanc Integration

##### Orthanc Version: Orthanc-MacOS-25.6.4-stable

#### Configure for ORTHANC in env. file and run the emulator: 
- ORTHANC_START_COMMAND_PATH: The command to start orthanc.
- ORTHANC_STATUS_URL: The url to ping whether orthanc is up. (http://127.0.0.1:8042)
- ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN: (boolean) Whether to shutdown orthanc when router is shutdowned.

#### Configuration of Orthanc

For the time being, we need to configure orthanc separately from router.

#### Orthanc config json (configMacOS.json):

- Need to add the lua script file path in LuaScripts.
- Need to add the path for Worklist folder
- Need to add the path for worklist plugin
```
{
  "Name": "MyOrthanc",
  "Verbose": true,
  "RemoteAccessAllowed": true,
  "AuthenticationEnabled" : false,
  "RegisteredUsers" : {
    "orthanc" : "orthanc"
  },

  "Plugins": [
      "./libModalityWorklists.dylib"
  ],


  // Number of seconds without receiving any instance before a
  // patient, a study or a series is considered as stable.
  "StableAge" : 10, 
  "LuaScripts": [
    "./lua/OnStableSeriesExport.lua"
  ],

  "ExecuteLuaEnabled": true,

  "Worklists": {
    "Enable": true,
    "Database": "./Worklists",
    "EnableComputedFields": true
  },

  "DicomModalities": {
    "findscu": [ "FINDSCU", "127.0.0.1", 4242 ],
    "ixcrouter": [ "IXCROUTER", "127.0.0.1", 4242 ],
    "orthanc": ["ORTHANC", "127.0.0.1", 4242 ]
  },

  "DicomModalitiesAETitle": ["IXCROUTER", "FINDSCU", "ORTHANC"], 
  
  "DicomAet": "ORTHANC",
  "DicomPort": 4242,
  "DicomScp": true,
  "DicomServerEnabled": true,

  "OrthancExplorer2": {
    "Enable": true,
    "IsDefaultOrthancUI": false
  },
  
  "LuaScriptsVariables": {
    "RouterStableSeriesURL": "http://localhost:3500/orthanc-handler/stableseries",
    "OrthancSeriesExportFolder": "/Path/to/folder/OrthancSeriesExports"
  }
}

```

##### Lua Script for Orthanc:

- Need to specify the api endpoint of the router where we will send the stableSeries data.
- Need to specify the Series export folder where zip files will be stored.

```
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

-- Called when a DICOM series becomes stable
function OnStableSeries(seriesId, tags)
  local seriesInstanceUID = tags["SeriesInstanceUID"]
  local timestamp = GetTimestamp()
  local filename = seriesInstanceUID .. "_" .. timestamp .. ".zip"
  local seriesFolder = exportFolder .. "/" .. seriesInstanceUID
  os.execute("mkdir -p " .. seriesFolder)
  local filePath = seriesFolder .. "/" .. filename

  -- Download ZIP archive of the series
  local zipData = RestApiGet("/series/" .. seriesId .. "/archive")

  -- Write to disk
  local f = assert(io.open(filePath, "wb"))
  f:write(zipData)
  f:close()

  print("Exported series to: " .. filePath)

  local study = ParseJson(RestApiGet("/series/" .. seriesId .. "/study"))

  local studyUUID = study["ID"]

  local payload = {
    event = "OnStableSeries",
    seriesId = seriesInstanceUID,
    studyId= studyUUID,
    timestamp = timestamp,
    filePath = filePath,
    seriesFolder = seriesFolder,
    exportFolder = exportFolder,
    
  }
  notifyWebhook("OnStableSeries", payload)
end

```

## Troubleshooting

**Issue                   Possible Cause	              Solution**
HL7 messages not parsed	  Incorrect format	            Use correct delimiters
Orthanc not triggering	  Webhook not configured	      Set Orthanc HttpPost plugin

## License
This project is proprietary and confidential. For internal use by INNOVXCARE.
