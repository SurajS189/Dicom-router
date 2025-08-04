import net from 'net';

const PORT = 2575;
const HOST = 'localhost';

// HL7 MLLP framing bytes
const SB = String.fromCharCode(0x0b);  // Start Block
const EB = String.fromCharCode(0x1c);  // End Block
const CR = String.fromCharCode(0x0d);  // Carriage Return

// Sample HL7 QRY^A19 message
// const hl7Message = [
//   'MSH|^~\\&|SENDER_QUERY_APP|SENDER_QUERY_FACILITY|DestApp|DestFac|20250714||ADT^A04|1234|P|2.6',
//   'PID|1||12345^^^HOSPITAL^MR||Doe^John^A||19800101|M|||123 Main St^^Metropolis^NY^10001||(555)123-4567^NET^Internet^john.doe@example.com||||||123456789012',
//   'NK1|1|Doe^Jane|SPO||(555)765-4321'
// ].join('\r');

// Sample HL7 QBP^Q11 message
// const hl7Message = [
//   'MSH|^~\&|LAB_APP|LAB_FACILITY|ReportServer|Facility|20250729110000||QBP^Q11|123456|P|2.6',
//   'QPD|SCAN_REPORT_QUERY|QRY12345|12345^^^HospitalMRN',
//   'RCP|I|1^RD'
// ].join('\r');

// Sample HL7 QRY^R02 message
const hl7Message = [
  'MSH|^~\&|LAB_APP|LAB_FACILITY|ReportServer|ReportFacility|20250730123000||QRY^R02|12345|P|2.6',
  'QRD|20250730123000|R|I|QRY12345|||1^RD|12345^^^HospitalMRN|DEM|REPORT',
].join('\r');

const framedMessage = SB + hl7Message + EB + CR;

const client = new net.Socket();

client.connect(PORT, HOST, () => {
  console.log('Connected to HL7 MLLP server');
  client.write(framedMessage);
});

client.on('data', (data) => {
  const response = data.toString();
  // Remove MLLP framing bytes for printing
  const cleanResponse = response.replace(/[\x0b\x1c\r]/g, '');
  console.log('Received HL7 response:\n', cleanResponse);
  client.destroy();
});

client.on('close', () => {
  console.log('Connection closed');
});

client.on('error', (err) => {
  console.error('Error:', err);
});