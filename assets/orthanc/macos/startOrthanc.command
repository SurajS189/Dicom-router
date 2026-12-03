#!/bin/bash
cd "$(dirname "$0")"
./Orthanc orthanc.json --logfile=orthanc.log
