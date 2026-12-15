const puppeteer = require('puppeteer');
const express = require('express');
const fs = require('fs');
const { execSync } = require('child_process');

(async () => {
  const app = express();
  app.use(express.static('.'));
  const server = app.listen(8080);

  const manifest = JSON.parse(fs.readFileSync('build/manifest.json', 'utf8'));
  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--autoplay-policy=no-user-gesture-required',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader'
    ]
  });

  const page = await browser.newPage();
  page.on('console', msg => console.log('BROWSER:', msg.text()));
  page.on('pageerror', err => console.error('PAGE ERROR:', err.message));

  await page.setViewport({ width: 1280, height: 720 });
  await page.goto('http://localhost:8080/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.studioReady === true || window.studioError', { timeout: 60000 });

  const err = await page.evaluate(() => window.studioError);
  if (err) throw new Error('Studio failed to initialize: ' + err);

  fs.mkdirSync('build/clips', { recursive: true });
  fs.mkdirSync('output', { recursive: true });

  await page.evaluate(() => {
    const canvas = document.getElementById('stage');
    const stream = canvas.captureStream(24);
    window.chunks = [];
    window.recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    window.recorder.ondataavailable = (e) => { if (e.data.size > 0) window.chunks.push(e.data); };
    window.recorder.start(200);
  });

  for (const item of manifest) {
    console.log(`Recording beat ${item.id}...`);
    await page.evaluate(
      (a, c, m) => window.playScene(a, c, m),
      item.audio, item.caption, item.motion
    );
  }

  const base64Video = await page.evaluate(() => {
    return new Promise((resolve) => {
      window.recorder.onstop = async () => {
        const blob = new Blob(window.chunks, { type: 'video/webm' });
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(blob);
      };
      window.recorder.stop();
    });
  });

  fs.writeFileSync('build/raw_video.webm', Buffer.from(base64Video, 'base64'));
  await browser.close();
  server.close();

  const listTxt = manifest.map(m => `file '..${m.audio}'`).join('\n');
  fs.writeFileSync('build/audio_list.txt', listTxt);
  execSync('ffmpeg -y -f concat -safe 0 -i build/audio_list.txt -c copy build/master_audio.mp3');
  execSync('ffmpeg -y -i build/raw_video.webm -i build/master_audio.mp3 -c:v libx264 -preset ultrafast -crf 25 -pix_fmt yuv420p -c:a aac -b:a 128k -shortest output/eric_brand_720p.mp4');
  console.log('Saved output/eric_brand_720p.mp4');
})();
