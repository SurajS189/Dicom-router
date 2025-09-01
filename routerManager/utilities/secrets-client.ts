/**
 * @file  secrets.ts
 * @description Fetches secrets from AWS Secrets Manager.
 * @author Quest-Global
 */

import { SecretsManagerClient, GetSecretValueCommand, GetSecretValueCommandOutput } from '@aws-sdk/client-secrets-manager';

/**
 * Fetches a secret from AWS Secrets Manager and returns it as a key-value object.
 *
 * @param {string} awsRegion - The AWS region where the secret is stored
 * @param {string} secretName - The name or ARN of the secret to fetch.
 * @returns {Promise<Record<string, string>>} A Promise that resolves to an object containing the secret keys and values.
 */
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
