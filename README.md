# ixc-dicom-router-app

`ixc-router` is a healthcare message router designed to handle HL7 and FHIR messages. It listens for incoming messages, processes and stores relevant data in a database, and manages outgoing messages by fetching required information from the database.

This project simplifies integration between healthcare systems by providing reliable parsing, validation, and routing for both HL7 and FHIR messaging standards.

## Features

- Robust HL7 message handling (versions 2.x)
- Support for FHIR resource processing
- Persistent storage of message data for audit and processing
- Configurable routing and processing pipelines

## Prerequisites

Before you begin, ensure you have met the following requirements:

- [Node.js](https://nodejs.org/) (v20.15.1 or later)
- [npm](https://www.npmjs.com/) (v10.7.0 or later) or [yarn](https://yarnpkg.com/) (v1.22.22 or later) (if applicable)

## Installation

1. **Clone the repository:**

   ```bash
   git clone https://github.com/eldhoinnovxcare/ixc-router.git
   ```

2. **Navigate to the project directory:**

   ```bash
   cd ixc-router
   ```

3. **Install dependencies:**
   This project leverages npm workspaces, hence run
   ```bash
   npm install
   ```
   for installation of dependencies

## Configuration (.env)

```
HL7_PORT=2575
FHIR_PORT=3000
ORTHANC_MANAGER_PORT=3500
NODE_TLS_REJECT_UNAUTHORIZED=0
# local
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
ORTHANC_WORKLIST_PATH=/Users/anum/Documents/Router/Orthanc-MacOS-25.6.4-stable/Worklists
ORTHANC_START_COMMAND_PATH=/Users/anum/Documents/Router/Orthanc-MacOS-25.6.4-stable/startOrthanc.command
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

### Running the Application

To start the application, use:

```bash
yarn start
```

To run on local

```bash
yarn dev
```

## Usage

1. **HL7:**
  Run the client application to send HL7 messages to port: 2575

  To test:
  ```bash
   cd test
   cd hl7
   ```

   Run test client:
   ```bash
   node client.js
   ```

2. **FHIR API:**
  Run the client API calls to port: 3000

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

## FHIR SCHEMAS

You can download fhir schemas from respective urls:

#### 🔗 R4 Link: https://hl7.org/fhir/R4/downloads.html

#### 🔗 R5 Link: https://hl7.org/fhir/R5/downloads.html

Both these schemas are making use of json-schema-draft-06 which can be download from 'ajv' library.