
# FHIR

## API Reference Sample

#### Create Patient - [POST]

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
      "text": "Arjun Mehta"
    }
  ],
  "telecom": [
    {
      "system": "phone",
      "value": "9876543210"
    },
    {
      "system": "email",
      "value": "arjun.mehta@example.com"
    }
  ],
  "gender": "male",
  "birthDate": "1985-10-25",
  "address": [
    {
      "text": "221B Baker Street, Mumbai"
    }
  ],
  "contact": [
    {
      "telecom": [
        {
          "system": "phone",
          "value": "9123456780"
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