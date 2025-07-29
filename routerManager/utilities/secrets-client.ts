/**
 * @file  [secrets.ts]
 * @description Fetches secrets from AWS Secrets Manager.
 * @author Quest-Global
 */

import { SecretsManagerClient, GetSecretValueCommand, GetSecretValueCommandOutput } from '@aws-sdk/client-secrets-manager';

export const getDBSecret = async ( awsRegion: string, secretName: string ): Promise<Record<string, string>> => {
  console.log(`Fetching secrets from AWS for ${awsRegion} and ${secretName}`);

  const client = new SecretsManagerClient({ region: awsRegion });

  const command = new GetSecretValueCommand({ SecretId: secretName });

  const response: GetSecretValueCommandOutput = await client.send(command);

  if (!response.SecretString) {
    throw new Error(`SecretString is undefined for secret ${secretName}`);
  }

  const secrets = JSON.parse(response.SecretString) as Record<string, string>;

  return secrets;
};
