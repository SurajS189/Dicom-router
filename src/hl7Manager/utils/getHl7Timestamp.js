/**
 * @file hl7Manager/utils/getHl7Timestamp.js
 * @description To time stamp Hl7 message.
 * @author Quest-Global 
 */

export function getHl7Timestamp() {
  const now = new Date();
  return (
    now.getFullYear().toString() +
    (now.getMonth() + 1).toString().padStart(2, '0') +
    now.getDate().toString().padStart(2, '0') +
    now.getHours().toString().padStart(2, '0') +
    now.getMinutes().toString().padStart(2, '0') +
    now.getSeconds().toString().padStart(2, '0')
  );
}
