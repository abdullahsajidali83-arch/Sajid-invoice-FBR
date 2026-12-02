const express = require('express');
const cors = require('cors');
const path = require('path');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Endpoint to check Render Server Outbound IP for FBR Whitelisting
app.get('/api/server-ip', (req, res) => {
  https.get('https://api.ipify.org?format=json', (resp) => {
    let data = '';
    resp.on('data', (chunk) => { data += chunk; });
    resp.on('end', () => {
      try {
        const parsed = JSON.parse(data);
        res.json({ success: true, ip: parsed.ip });
      } catch (e) {
        res.json({ success: false, ip: 'Unavailable', error: e.message });
      }
    });
  }).on('error', (err) => {
    res.json({ success: false, ip: 'Error fetching IP', error: err.message });
  });
});

// Proxy/Mock endpoint for FBR Digital Invoicing API (Sandbox & Production)
app.post('/api/fbr/post-invoice', async (req, res) => {
  try {
    const { environment, token, apiUrl, invoicePayload } = req.body;
    if (!invoicePayload) {
      return res.status(400).json({ success: false, message: 'Invoice payload missing' });
    }

    // If real FBR URL & Token provided, forward request to FBR
    if (apiUrl && token && apiUrl.startsWith('http')) {
      const targetUrl = new URL(apiUrl);
      const postData = JSON.stringify(invoicePayload);
      const options = {
        hostname: targetUrl.hostname,
        port: targetUrl.port || 443,
        path: targetUrl.pathname + targetUrl.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'Content-Length': Buffer.byteLength(postData)
        }
      };

      const fbrReq = https.request(options, (fbrRes) => {
        let body = '';
        fbrRes.on('data', (chunk) => body += chunk);
        fbrRes.on('end', () => {
          try {
            const json = JSON.parse(body);
            return res.status(fbrRes.statusCode).json({ success: fbrRes.statusCode < 300, fbrResponse: json });
          } catch (e) {
            return res.status(fbrRes.statusCode).json({ success: false, rawResponse: body });
          }
        });
      });

      fbrReq.on('error', (err) => {
        return res.status(502).json({ success: false, message: 'FBR Server Connection Error: ' + err.message });
      });

      fbrReq.write(postData);
      fbrReq.end();
    } else {
      // Simulated Sandbox Response when no live endpoint is configured
      const fbrInvNum = 'FBR-' + Date.now().toString().slice(-8) + '-' + Math.floor(100 + Math.random() * 900);
      return res.json({
        success: true,
        mode: environment || 'sandbox',
        fbrResponse: {
          InvoiceNumber: fbrInvNum,
          Response: 'Invoice received successfully (Sandbox Simulation)',
          Code: '100',
          Timestamp: new Date().toISOString()
        }
      });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`eZ Invoice Cloud v4 running on port ${PORT}`);
});
