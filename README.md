# realistic-theme-templates-generator

This repository is ready to deploy on **Railway** via GitHub.

## Features
- Public frontend for generating realistic high-resolution 2D assets:
  Themes, Templates, Logos, Brand Tags, Labels.
- Image generation adapters: **Stability** (Platform API) and **OpenAI** (gpt-image-1).
- SVG export, layered ZIP export, PSD export (basic), Shopify CSV export.
- Optional S3 upload (set AWS env vars) — otherwise assets served from `/public/generated`.

## Deployment (Railway)
1. Create a new GitHub repository named `realistic-theme-templates-generator` and push this code.
2. Create a Railway project and connect it to this GitHub repo.
3. Add Railway variables (Environment):
   - `STABILITY_API_KEY`
   - `STABILITY_MODEL` (optional)
   - `OPENAI_API_KEY` (optional)
   - `IMAGE_PROVIDER` (stability or openai)
   - Optional S3: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET`, `AWS_REGION`
4. (Optional) In GitHub, add a secret `RAILWAY_TOKEN` if you want the deploy action to call Railway CLI.
5. Deploy — Railway will install dependencies and run `npm start`.

## Local run
1. Copy `.env.example` to `.env` and fill keys.
2. Install deps:
   ```
   npm install
   ```
3. Start:
   ```
   npm start
   ```
4. Open http://localhost:3000

## Notes
- Stability endpoint used: `POST https://api.stability.ai/v1/generation/{model}/text-to-image`.
- Provide valid API keys for image generation.
- This is a public/demo version — no authentication. For production, add authentication and rate limiting.
