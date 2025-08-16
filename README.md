# ixc-dicom-router-app

`ixc-dicom-router-app` is a Node.js-based integration service designed to handle healthcare data communication. It supports:

- HL7 message ingestion and processing
- FHIR resource management
- Orthanc PACS integration for DICOM modality pushes
- Centralized logging with Winston and Graylog
- Database logging and audit trails

> Built to streamline interoperability between hospital systems, EMRs, imaging modalities, and backend services.

## Table of Contents

- [Features](#features)
- [Architecture Overview](#architecture-overview)
- [Prerequisites](#Prerequisites)
- [Installation](#Installation)
- [Configuration](#configuration)
- [Usage](#usage)
- [HL7 Message Handler](#hl7-message-handler)
- [FHIR Message Handler](#fhir-message-handler)
- [Orthanc Integration](#orthanc-integration)
- [Logging](#logging)
- [Troubleshooting](#troubleshooting)
- [License](#License)

## Features

- Robust HL7 message handling (version 2.6)
- Support for FHIR resource processing (version r4)
- Persistent storage of message data for audit and processing
- Orthanc integration for DICOM modality push events
- Centralized logging to Graylog for production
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
- PostgreSQL
- Graylog (optional, for centralized logs)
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

```
# local
HL7_PORT=2575
FHIR_PORT=3000
ORTHANC_MANAGER_PORT=3500
NODE_TLS_REJECT_UNAUTHORIZED=0
NODE_ENV=local
ENVIRONMENT_NODE_ENV=local
ENVIRONMENT_RESOURCE_PATH=app
ENVIRONMENT_APP_AWS_VAULT_ENABLED=N
ENVIRONMENT_APP_AWS_VAULT_REGION=ap-south-1
ENVIRONMENT_APP_KNEX_AWS_VAULT_KEY=ixc-nprd-aps1-rds-key-01
ENVIRONMENT_APP_REDIS_AWS_VAULT_KEY=ixc-nprd-aps1-cache-key-01
ENVIRONMENT_APP_KNEX_RDS_DB_NAME=spark
ENVIRONMENT_APP_KNEX_DB_SCHEMA_NAME=spark
ENVIRONMENT_APP_RDS_MIN_CONNECTIONS=5
ENVIRONMENT_APP_RDS_MAX_CONNECTIONS=10
ENVIRONMENT_APP_RDS_ACQUIRE_CONNECTION_TIMEOUT=60000
ENVIRONMENT_APP_REDIS_HOST=localhost
ENVIRONMENT_APP_REDIS_PORT=6379
ENVIRONMENT_APP_REDIS_PASSWORD=
NODE_TLS_REJECT_UNAUTHORIZED=true
ENVIRONMENT_USER_COGNITO_JWKS_URI=https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_YYCfDay7G/.well-known/jwks.json
ENVIRONMENT_S3_LOGS_BUKET_NAME=dicom-router-ap-south-1
ENVIRONMENT_S3_BUKET_NAME=dicom-router-ap-south-1
ENVIRONMENT_S3_BUKET_ACCESS_KEY_ID=***REMOVED-AWS-KEY***
ENVIRONMENT_S3_BUKET_ACCESS_KEY=JpXoTzejtx7gE+ERM0monvcJN0mElzCTreKHE5lJ
ORTHANC_STATUS_URL=http://localhost:8042/system
ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN=true
ORTHANC_WORKLIST_PATH=/Folder/path/to/Orthanc-MacOS-25.6.4-stable/Worklists
ORTHANC_START_COMMAND_PATH=/Folder/path/to/Orthanc-MacOS-25.6.4-stable/startOrthanc.command
##not need in cloud
ENVIRONMENT_APP_KNEX_RDS_CLIENT=pg
ENVIRONMENT_APP_KNEX_RDS_USER=postgres
ENVIRONMENT_APP_KNEX_RDS_PASSWORD=password
ENVIRONMENT_APP_KNEX_RDS_HOST=localhost
ENVIRONMENT_APP_KNEX_RDS_SSL_ENABLED=N
#for testing prod logging
ENVIRONMENT_APP_GRAYLOG_SERVER=127.0.0.1
ENVIRONMENT_APP_GRAYLOG_PORT=12201
ENVIRONMENT_SERVICE_GRAYLOG_LEVEL=info
ENVIRONMENT_SERVICE_GRAYLOG_APP_NAME=local-test-app
ENVIRONMENT_SERVICE_GRAYLOG_APP_TYPE=api
ENVIRONMENT_LABEL=prod
ENVIRONMENT_CHANNEL=stable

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

Configure ORTHANC folder path in env. file and run the emulator.

## Logging

Local: logs are colorized in the console

Production: logs are sent to Graylog via UDP

Uses Winston with environment-based transport configuration

- Example usage: 
```
import Logger from './logger';
const logger = new Logger().createLogger(__filename);
logger.info('Received HL7 message');
```

## Troubleshooting

**Issue                   Possible Cause	              Solution**
No logs in Graylog	      UDP blocked or Graylog down	  Check host/port; Set NODE_ENV=production
No logs in console	      Wrong NODE_ENV or log level	  Set NODE_ENV=local
HL7 messages not parsed	  Incorrect format	            Use correct delimiters
Orthanc not triggering	  Webhook not configured	      Set Orthanc HttpPost plugin

## License
This project is proprietary and confidential. For internal use by INNOVXCARE.