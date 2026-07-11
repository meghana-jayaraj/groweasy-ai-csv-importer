// Node.js test for the /api/import endpoint using form-data package
// Run from d:\Assignment\backend: node src/test_http.js
const path = require('path');
const fs = require('fs');
const http = require('http');

// Simple multipart form builder
function buildMultipart(filePath, fieldName) {
  const boundary = '----NodeTestBoundary' + Date.now();
  const fileName = path.basename(filePath);
  const fileContent = fs.readFileSync(filePath);

  const head = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\n` +
    `Content-Type: text/csv\r\n` +
    `\r\n`
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const body = Buffer.concat([head, fileContent, tail]);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

async function testImport(csvPath) {
  return new Promise((resolve, reject) => {
    const { body, contentType } = buildMultipart(csvPath, 'file');

    const options = {
      hostname: 'localhost',
      port: 5000,
      path: '/api/import',
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        'Content-Length': body.length,
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ statusCode: res.statusCode, body: parsed });
        } catch {
          resolve({ statusCode: res.statusCode, body: data });
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  const csvFiles = [
    'd:\\Assignment\\sample-csvs\\sample_facebook_leads.csv',
    'd:\\Assignment\\sample-csvs\\sample_realestate.csv',
    'd:\\Assignment\\sample-csvs\\sample_standard.csv',
  ];

  for (const csvPath of csvFiles) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`Testing: ${path.basename(csvPath)}`);
    console.log('='.repeat(60));

    try {
      const result = await testImport(csvPath);
      const b = result.body;
      console.log('HTTP Status:', result.statusCode);
      console.log('success:', b.success);

      if (!b.success) {
        console.log('ERROR MESSAGE:', b.message || b.error);
        console.log('batchFailures:', JSON.stringify(b.batchFailures, null, 2));
        continue;
      }

      console.log('summary:', JSON.stringify(b.summary));
      console.log('batchFailures:', b.batchFailures?.length || 0);

      if (b.parsedRecords?.length) {
        console.log('\nParsed Records:');
        b.parsedRecords.forEach((r, i) => {
          console.log(`  [${i + 1}] ${r.name} | ${r.email || '(no email)'} | mobile=${r.mobile_without_country_code} | cc=${r.country_code} | ${r.crm_status} | src=${r.data_source}`);
          if (r.crm_note) console.log(`       note: ${r.crm_note}`);
        });
      }

      if (b.skippedRecords?.length) {
        console.log('\nSkipped Records:');
        b.skippedRecords.forEach((s) => {
          console.log(`  row ${s.row + 1}: ${s.reason}`);
        });
      }
    } catch (e) {
      console.error('Request failed:', e.message);
    }
  }
}

main().catch(console.error);
