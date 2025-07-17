/**
 * @file hl7Manager/utils/generateMessageId.js
 * @description To generate a message Id.
 * @author Quest-Global 
 */

export function generateMessageId() {
  const timestampPart = Date.now().toString();
  const randomPart = Math.floor(Math.random() * 100000).toString().padStart(5, '0');
  return `${timestampPart}${randomPart}`.substring(0, 20);
}
