/*
Backend server (public, no auth)
- Adapters: Stability Platform API & OpenAI image generations
- Optional S3 upload if AWS creds provided
*/

import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import fetch from 'node-fetch';
import archiver from 'archiver';
import { writePsdBuffer } from 'ag-psd';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
dotenv.config();

const app = express();
app.use(express.json({ limit: '100mb' }));
app.use(express.static(path.join(process.cwd(), 'public')));

const GENERATED_DIR = path.join(process.cwd(), 'public', 'generated');
if (!fs.existsSync(GENERATED_DIR)) fs.mkdirSync(GENERATED_DIR, { recursive: true });

function buildPrompt(type, prompt, brandText, color) {
  let base = `High resolution photorealistic ${type} design. ${prompt}.`;
  if (brandText) base += ` Include brand text: "${brandText}".`;
  if (color) base += ` Use primary color: ${color}.`;
  base += ' Studio lighting, sharp details, high DPI, transparent background if suitable.';
  return base;
}

async function generateOpenAI(prompt, size='2048x2048') {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set');
  const r = await fetch('https://api.openai.com/v1/images/generations', {
    method:'POST',
    headers:{ 'Content-Type':'application/json', 'Authorization': 'Bearer ' + process.env.OPENAI_API_KEY },
    body: JSON.stringify({ model:'gpt-image-1', prompt, size })
  });
  if (!r.ok) { const t = await r.text(); throw new Error('OpenAI error: '+t); }
  const data = await r.json();
  if (data.data && data.data[0].b64_json) {
    const buf = Buffer.from(data.data[0].b64_json, 'base64');
    const filename = `gen_${Date.now()}.png`;
    fs.writeFileSync(path.join(GENERATED_DIR, filename), buf);
    return `/generated/${filename}`;
  } else if (data.data && data.data[0].url) {
    return data.data[0].url;
  } else throw new Error('Unknown OpenAI response');
}

async function generateStability(prompt, model='stable-diffusion-xl-1024-v1-0', width=2048, height=2048, samples=1) {
  if (!process.env.STABILITY_API_KEY) throw new Error('STABILITY_API_KEY not set');
  const endpoint = `https://api.stability.ai/v1/generation/${model}/text-to-image`;
  const payload = { text_prompts: [{ text: prompt }], cfg_scale: 7, width, height, samples };
  const r = await fetch(endpoint, {
    method:'POST',
    headers:{ 'Content-Type':'application/json', 'Accept':'application/json', 'Authorization': `Bearer ${process.env.STABILITY_API_KEY}` },
    body: JSON.stringify(payload)
  });
  if (!r.ok) { const t = await r.text(); throw new Error('Stability error: '+t); }
  const data = await r.json();
  const out = [];
  if (data.artifacts) {
    for (const art of data.artifacts) {
      if (art.base64) {
        const buf = Buffer.from(art.base64, 'base64');
        const filename = `gen_${Date.now()}_${Math.floor(Math.random()*1000)}.png`;
        fs.writeFileSync(path.join(GENERATED_DIR, filename), buf);
        out.push(`/generated/${filename}`);
      } else if (art.url) {
        out.push(art.url);
      }
    }
  }
  if (out.length===0) throw new Error('No artifacts from Stability');
  return out.length===1 ? out[0] : out;
}

async function generateImage(provider, prompt, opts={}) {
  if (provider === 'openai') return await generateOpenAI(prompt, opts.size || '2048x2048');
  return await generateStability(prompt, opts.model || process.env.STABILITY_MODEL || 'stable-diffusion-xl-1024-v1-0', opts.width || 2048, opts.height || 2048, opts.samples || 1);
}

async function saveToS3(buffer, key, contentType='application/octet-stream') {
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.S3_BUCKET) throw new Error('S3 not configured');
  const client = new S3Client({ region: process.env.AWS_REGION || 'us-east-1', credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } });
  await client.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: buffer, ContentType: contentType, ACL:'public-read' }));
  return `https://${process.env.S3_BUCKET}.s3.amazonaws.com/${key}`;
}

async function maybeUpload(localPath, keyName, contentType='application/octet-stream') {
  if (process.env.AWS_ACCESS_KEY_ID && process.env.S3_BUCKET) {
    const buf = fs.readFileSync(localPath);
    return await saveToS3(buf, keyName, contentType);
  } else {
    return `/generated/${Path.basename(localPath)}`;
  }
}

app.post('/api/generate', async (req,res)=> {
  const { provider='stability', type, prompt, brandText, color, variations=1 } = req.body;
  if (!prompt) return res.status(400).json({ error: 'Prompt required' });
  const final = buildPrompt(type,prompt,brandText,color);
  try {
    const images = [];
    for (let i=0;i<variations;i++) {
      const url = await generateImage(provider, final, {});
      images.push({ id: `img_${Date.now()}_${i}`, imageUrl: url });
    }
    res.json({ variations: images });
  } catch(err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/export-svg', async (req,res)=> {
  const { brandText='Brand', color='#000', font='Sans', bg } = req.body;
  try {
    const svg = createSvg(brandText,color,font);
    const fname = `svg_${Date.now()}.svg`;
    const fpath = path.join(GENERATED_DIR, fname);
    fs.writeFileSync(fpath, svg, 'utf8');
    const url = await maybeUpload(fpath, fname, 'image/svg+xml');
    res.json({ url });
  } catch(err) { console.error(err); res.status(500).json({ error: err.message }); }
});

app.post('/api/export-psd', async (req,res)=> {
  const { brandText='Brand', color='#000', font='Sans', bg } = req.body;
  try {
    const width = 2048, height = 2048;
    const psd = { children: [ { name:'Background', left:0, top:0, right:width, bottom:height, canvas: { width, height, data: new Uint8Array(width*height*4) } }, { name:'Text', left:0, top:0, right:width, bottom:height, canvas: { width, height, data: new Uint8Array(width*height*4) } } ] };
    const buffer = writePsdBuffer(psd);
    const fname = `design_${Date.now()}.psd`;
    const fpath = path.join(GENERATED_DIR, fname);
    fs.writeFileSync(fpath, buffer);
    const url = await maybeUpload(fpath, fname, 'application/octet-stream');
    res.json({ url });
  } catch(err) { console.error(err); res.status(500).json({ error: err.message }); }
});

app.post('/api/layered-export', async (req,res)=> {
  const { brandText='Brand', color='#000', font='Sans', bg } = req.body;
  try {
    let bgLocal = path.join(GENERATED_DIR, 'sample_transparent.png');
    if (bg && bg.startsWith('/generated/')) bgLocal = path.join(process.cwd(), 'public', bg.replace('/generated/','generated/'));
    else if (bg && (bg.startsWith('http://') || bg.startsWith('https://'))) {
      const r = await fetch(bg);
      const buf = await r.buffer();
      const name = `bg_${Date.now()}.png`;
      fs.writeFileSync(path.join(GENERATED_DIR, name), buf);
      bgLocal = path.join(GENERATED_DIR, name);
    }
    const svg = createSvg(brandText,color,font);
    const svgName = `text_${Date.now()}.svg`;
    fs.writeFileSync(path.join(GENERATED_DIR, svgName), svg, 'utf8');
    const zipName = `layered_${Date.now()}.zip`;
    const zipPath = path.join(GENERATED_DIR, zipName);
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip');
    archive.pipe(output);
    archive.file(bgLocal, { name: 'background.png' });
    archive.file(path.join(GENERATED_DIR, svgName), { name: 'text_layer.svg' });
    await archive.finalize();
    const url = await maybeUpload(zipPath, zipName, 'application/zip');
    res.json({ zipUrl: url });
  } catch(err) { console.error(err); res.status(500).json({ error: err.message }); }
});

app.post('/api/shopify-export', async (req,res)=> {
  const { title='Product', body_html='', vendor='AI Brand', tags='ai', images=[] } = req.body;
  try {
    const header = 'Title,Body (HTML),Vendor,Tags,Image Src\n';
    let csv = header;
    for (const img of images) {
      csv += `"${title}","${body_html}","${vendor}","${tags}","${img}"\n`;
    }
    const fname = `shopify_${Date.now()}.csv`;
    const fpath = path.join(GENERATED_DIR, fname);
    fs.writeFileSync(fpath, csv, 'utf8');
    const url = await maybeUpload(fpath, fname, 'text/csv');
    res.json({ csvUrl: url });
  } catch(err) { console.error(err); res.status(500).json({ error: err.message }); }
});

// helpers
function createSvg(brandText, color, font) {
  const primary = brandText ? brandText.split(' ')[0] : 'Brand';
  const secondary = brandText ? brandText.split(' ').slice(1).join(' ') : '';
  const fontFamily = font === 'Serif' ? 'Playfair Display, serif' : font === 'Script' ? 'Great Vibes, cursive' : font === 'Mono' ? 'Roboto Mono, monospace' : 'Inter, system-ui, sans-serif';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">
  <style>
    .primary { font-family: "${fontFamily}"; font-size:420px; fill: ${color}; font-weight:900; text-anchor:middle; dominant-baseline:central; }
    .secondary { font-family: "${fontFamily}"; font-size:160px; fill: ${color}; opacity:0.9; text-anchor:middle; dominant-baseline:central; }
  </style>
  <g id="bg"></g>
  <g id="primary"><text x="50%" y="45%" class="primary">${escapeXml(primary)}</text></g>
  <g id="secondary"><text x="50%" y="60%" class="secondary">${escapeXml(secondary)}</text></g>
</svg>`;
}

function escapeXml(unsafe) {
  if (!unsafe) return '';
  return unsafe.replace(/[<>&'"]/g, function (c) {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case "'": return '&apos;';
      case '"': return '&quot;';
    }
  });
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=> console.log('Server running on ' + PORT));
