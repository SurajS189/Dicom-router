/**
 * @file  labmat-webhook-mock.ts
 * @description Standalone stand-in for Labmat's report-callback webhook (Endpoint B),
 *              for testing the router's report-out delivery without a real Labmat
 *              endpoint. Deliberately has NO dependency on the rest of the router —
 *              it only needs to look like what docs/labmat-integration-api.md §4
 *              describes Labmat's side as doing.
 *
 * Usage:
 *   npx tsx router-manager/vendor-api-manager/dev/labmat-webhook-mock.ts [port]
 *
 *   # to also verify X-Spark-Signature (must match the destination's SIGNING_SECRET
 *   # in config.json):
 *   MOCK_LABMAT_SECRET=<same secret as config.json SIGNING_SECRET> npx tsx .../labmat-webhook-mock.ts
 *
 * Point the router's LABMAT destination BASE_URL at this server, e.g.:
 *   "BASE_URL": "http://localhost:4001"
 *   "UPLOAD_PATH": "/webhook"
 */
import crypto from 'crypto';
import express from 'express';

const PORT = Number(process.argv[2]) || 4001;
const SECRET = process.env.MOCK_LABMAT_SECRET;

const app = express();
app.use(express.json({ limit: '5mb' }));

app.post('/webhook', (req, res) => {
    const signature = req.header('X-Spark-Signature');

    if (SECRET) {
        const expected = crypto.createHmac('sha256', SECRET).update(JSON.stringify(req.body)).digest('hex');
        const valid = signature === expected;
        console.log(`[labmat-webhook-mock] X-Spark-Signature: ${valid ? 'VALID' : 'INVALID/MISSING'} (got=${signature ?? '<none>'})`);
    } else if (signature) {
        console.log(`[labmat-webhook-mock] X-Spark-Signature present but MOCK_LABMAT_SECRET not set — skipped verification (got=${signature})`);
    }

    console.log(`[labmat-webhook-mock] POST ${req.path} @ ${new Date().toISOString()}`);
    console.log(JSON.stringify(req.body, null, 2));

    res.status(200).json({ status: 'ok' });
});

app.listen(PORT, () => {
    console.log(`[labmat-webhook-mock] listening on http://localhost:${PORT} — POST to /webhook`);
    console.log(`[labmat-webhook-mock] signature verification: ${SECRET ? 'ENABLED' : 'disabled (set MOCK_LABMAT_SECRET to enable)'}`);
});
