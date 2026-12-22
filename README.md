CL-02 • Upload all files to the repository root. The build creates missing netlify/functions entries. Check /version.txt after deploy.

# Chamod Learn • Netlify Admin

## පළමු වතාවට setup කරන හැටි

1. ZIP එක extract කරලා අලුත් GitHub repository එකක root එකට files හා netlify folder එක දාන්න. පරණ guest build එකේ functions එක්ක මිශ්‍ර කරන්න එපා.
2. Netlify → Add new project → Import an existing project හරහා ඒ repository එක තෝරන්න. Build command `npm run build`, publish directory `dist`, functions `netlify/functions`. Use Node 24. The included netlify.toml sets these build options. A static dist-only upload will not run the functions.
3. Firebase Console → chamod-ai → Authentication → Sign-in method → Google enable කරන්න. Settings → Authorized domains තුළ Netlify hostname එක (https:// නැතුව) දාන්න.
4. Firebase Project settings → General → Your apps → chamod-ai → Config එකේ apiKey අගය ගන්න. Netlify Project configuration → Environment variables තුළ FIREBASE_WEB_API_KEY ලෙස දාන්න. This is a public web key and is returned to the browser. Never put a service account key here. The project ID, default auth domain and app ID already match the Chamod AI Web app.
5. Firebase Authentication → Users එකේ ඔයාගේ Google email එකට අදාළ User UID එක ADMIN_UID ලෙස Netlify එකේ දාන්න. Email හෝ App ID එක දාන්න එපා. If the account is missing, deploy with FIREBASE_WEB_API_KEY first, open the home page, choose Guest → Sign in with Google, then copy the newly created UID from Firebase Users.
6. Optional GEMINI_API_KEY enables AI search. Keep this secret in Netlify. Give variables Functions access in the production context and redeploy after changes. Don't share production credentials with untrusted preview deployments.
7. Open /admin on your own site. Sign in with the matching Google account. The admin button is also available on the home page after sign-in.

## Paper එකක් දාන්න

Admin → + Add paper → title, subject, category, grade, year, medium, minutes, type → Question PDF → Publish paper. Answer PDF එක optional. එක් වරකට PDF එකතුව 4,000,000 bytes දක්වා පමණයි. Files දෙකේ එකතුව වැඩි නම් පළමුව question එක දාලා Papers → Edit හරහා answer එක පසුව දාන්න. Upload only materials you can distribute.

Check the home page in a private window. Try preview, Sinhala search, download and answer download. Use Archive to hide a paper and Restore to bring it back. Archiving does not erase blobs. Comments can be hidden and restored. Public pages include nine practice papers. Guest reading, saved papers and history work without Google. Saved papers and history stay in the browser.

## How the backend is built

- index.html contains both views. build.mjs generates dist/index.html. Routes are configured in netlify.toml and the exported config objects in netlify/functions.
- api.js handles catalog, PDF, comments, ratings and admin requests. gemini.js uses the same catalog for /assistant. assistant.js parses queries. Without a key, local search still runs.
- backend.js checks Google sign-in with Firebase's accounts:lookup endpoint, checks project and provider, and compares the verified UID with ADMIN_UID on each administrative request. Never replace this with a client-side email check.
- storage.js uses Netlify Blobs store papermind-v1. PDF objects and a SQLite metadata snapshot persist separately. Conditional writes retry conflicts. This small-site implementation reads the whole metadata snapshot per request. For larger traffic migrate to a managed database. Retain original PDFs separately. A new Netlify site gets separate data. No previous site's private data is migrated.
- To run backend checks on Node 24, run npm ci then npm test. Tests use a local Blobs server and simulated Firebase identity. Use Netlify Dev for integrated preview and authorize the development hostname only if needed.

## Troubleshooting

- Google unavailable → check FIREBASE_WEB_API_KEY, Google provider, authorized domain, then redeploy. An HTTP referrer restricted Firebase key can prevent server-side lookup. Review Firebase Authentication API access before changing restrictions.
- Access denied → check User UID, not Firebase App ID. Sign out and sign in again.
- 404 → check that both functions were deployed and the repository root contains netlify.toml.
- Storage busy → retry once. Check function logs for runtime errors. Node must support node:sqlite.
- Public comments and Gemini usage can attract abuse. Review rate limits and API quotas before opening the site to a large audience.

## Local preview

Extract the entire ZIP and open index.html directly. The local preview has nine sample papers. Deploy the full source via GitHub to use backend features at /admin. The static preview file is excluded from the Netlify build.
