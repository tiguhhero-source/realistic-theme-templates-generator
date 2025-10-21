// Simple frontend interactions (public version)
async function postJSON(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
}

const previewImage = document.getElementById('previewImage');
const overlayText = document.getElementById('overlayText');
const statusEl = document.getElementById('status');
const generateBtn = document.getElementById('generateBtn');
const downloadBtn = document.getElementById('downloadBtn');
const exportSvgBtn = document.getElementById('exportSvgBtn');
const layeredBtn = document.getElementById('layeredBtn');
const psdBtn = document.getElementById('psdBtn');
const shopifyBtn = document.getElementById('shopifyBtn');
const variationsDiv = document.getElementById('variations');

document.getElementById('brandText').addEventListener('input', (e)=> overlayText.innerText = e.target.value || 'Your Brand');
document.getElementById('primaryColor').addEventListener('input', (e)=> overlayText.style.color = e.target.value);

generateBtn.addEventListener('click', async ()=> {
  const provider = document.getElementById('provider').value;
  const type = document.getElementById('designType').value;
  const prompt = document.getElementById('prompt').value;
  const brandText = document.getElementById('brandText').value;
  const color = document.getElementById('primaryColor').value;
  if (!prompt) { alert('Please enter a prompt'); return; }
  statusEl.innerText = 'Generating...';
  generateBtn.disabled = true;
  try {
    const res = await postJSON('/api/generate', { provider, type, prompt, brandText, color, variations: 3 });
    if (res.error) throw new Error(res.error);
    if (res.variations && res.variations.length) {
      previewImage.src = res.variations[0].imageUrl;
      window.lastImage = res.variations[0].imageUrl;
      downloadBtn.disabled = false;
      exportSvgBtn.disabled = false;
      layeredBtn.disabled = false;
      psdBtn.disabled = false;
      shopifyBtn.disabled = false;
      variationsDiv.innerHTML = '';
      res.variations.forEach(v => {
        const img = document.createElement('img');
        img.src = v.imageUrl;
        img.style.width = '84px';
        img.style.margin = '6px';
        img.style.cursor = 'pointer';
        img.addEventListener('click', ()=> { previewImage.src = v.imageUrl; window.lastImage = v.imageUrl; });
        variationsDiv.appendChild(img);
      });
      statusEl.innerText = 'Done.';
    } else {
      statusEl.innerText = 'No images returned.';
    }
  } catch (err) {
    console.error(err);
    statusEl.innerText = 'Error: ' + err.message;
  } finally {
    generateBtn.disabled = false;
  }
});

downloadBtn.addEventListener('click', ()=> {
  const a = document.createElement('a'); a.href = window.lastImage; a.download = 'design.png'; document.body.appendChild(a); a.click(); a.remove();
});
exportSvgBtn.addEventListener('click', async ()=> {
  const res = await postJSON('/api/export-svg', { brandText: document.getElementById('brandText').value, color: document.getElementById('primaryColor').value, bg: window.lastImage });
  if (res.url) { const a=document.createElement('a'); a.href=res.url; a.download='logo.svg'; document.body.appendChild(a); a.click(); a.remove(); }
});
layeredBtn.addEventListener('click', async ()=> {
  const res = await postJSON('/api/layered-export', { brandText: document.getElementById('brandText').value, color: document.getElementById('primaryColor').value, bg: window.lastImage });
  if (res.zipUrl) { const a=document.createElement('a'); a.href=res.zipUrl; a.download='layered.zip'; document.body.appendChild(a); a.click(); a.remove(); }
});
psdBtn.addEventListener('click', async ()=> {
  const res = await postJSON('/api/export-psd', { brandText: document.getElementById('brandText').value, color: document.getElementById('primaryColor').value, bg: window.lastImage });
  if (res.url) { const a=document.createElement('a'); a.href=res.url; a.download='design.psd'; document.body.appendChild(a); a.click(); a.remove(); }
});
shopifyBtn.addEventListener('click', async ()=> {
  const res = await postJSON('/api/shopify-export', { title: document.getElementById('brandText').value || 'Product', body_html: document.getElementById('prompt').value || '', vendor: 'AI Brand', tags: 'ai,generated', images: [ window.lastImage ] });
  if (res.csvUrl) { const a=document.createElement('a'); a.href=res.csvUrl; a.download='shopify.csv'; document.body.appendChild(a); a.click(); a.remove(); }
});
