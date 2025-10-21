import net from 'net';


const PORT = 2575;
const HOST = 'localhost';

// HL7 MLLP framing bytes
const SB = String.fromCharCode(0x0b);  // Start Block
const EB = String.fromCharCode(0x1c);  // End Block
const CR = String.fromCharCode(0x0d);  // Carriage Return

// Sample HL7 ADT^A04 message
// const hl7Message = [
//   'MSH|^~\\&|SENDER_QUERY_APP|SENDER_QUERY_FACILITY|DestApp|DestFac|20250714||ADT^A04|1234|P|2.6',
//   'PID|1|123456|12345^^^HOSPITAL^MR||Doe^John^A||19800101|male|||123 Main St^^Metropolis^NY^10001||9876543210^NET^Internet^john.doe@example.com||||||123456789012',
//   'NK1|1|Doe^Jane|SPO||9123456780'
// ].join('\r');

// Sample HL7 QBP^Q11 message
// const hl7Message = [
//   'MSH|^~\&|LAB_APP|LAB_FACILITY|ReportServer|Facility|20250729110000||QBP^Q11|123456|P|2.6',
//   'QPD|SCAN_REPORT_QUERY|QRY12345|12345^^^HospitalMRN',
//   'RCP|I|1^RD'
// ].join('\r');

// Sample HL7 QRY^R02 message
// const hl7Message = [
//   'MSH|^~\&|LAB_APP|LAB_FACILITY|ReportServer|ReportFacility|20250730123000||QRY^R02|12345|P|2.6',
//   'QRD|20250730123000|R|I|QRY12345|||1^RD|12345^^^HospitalMRN|DEM|REPORT',
// ].join('\r');

// // Sample HL7 ADT^A01 message
// const hl7Message = [
//   'MSH|^~\&|SENDER_QUERY_APP|SENDER_QUERY_FACILITY|TargetApp|TargetFacility|20250812103000||ADT^A01|MSG00001|P|2.6',
//   'EVN|A01|20250812103000',
//   'PID|1|123456|12345^^^MyHospital^MR||Doe^John^A^^Mr.||19800101|M|||123 Main St^^Hometown^CA^90210||555-123-4567|||S||123456789|987-65-4321',
//   'PV1|1|I|ER^101^1^MyHospital|||12345^Smith^Gregory^A^Dr.^^^L|67890^Johnson^Emily^B^Dr.^^^R||||||||||||V123456||||||||||||||||||||||Registered|||20250812090000',
// ].join('\r');

// Sample HL7 ORM^O01 message
const hl7Message = [
  'MSH|^~\&|SENDER_QUERY_APP|SENDER_QUERY_FACILITY|TargetApp|TargetFacility|20250812103000||ORM^O01|MSG00001|P|2.6',
  'PID|1|851511df-396a-400c-88fa-cd309f5b5503|123456^^^MyHospital^MR||Doe^John^A^^Mr.||19800101|M|||123 Main St^^Hometown^CA^90210||555-123-4567|||S||123456789|987-65-4321',
  'PV1|1|I|ER^101^1^MyHospital|||12345^Smith^Gregory^A^Dr.^^^L|67890^Johnson^Emily^B^Dr.^^^R||||||||||||V123456||||||||||||||||||||||Registered|||20250812090000',
  'ORC|NW|STUDY123',
  'OBR|1|STUDY123||CT CHEST^CTCHEST^L|||20250814100000||||||History of trauma||20250814100500|Smith^John^^^Dr.||||||||CT|||||||CHEST^CHEST^L|Jones^Emily^^^Dr.||||20250814103000',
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