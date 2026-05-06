# NineHertz LLM Tracker

A proper web tool to check if ninehertz.com appears in ChatGPT responses.

## How to run

1. Open Terminal (Mac) or Command Prompt (Windows)

2. Go into this folder:
   cd path/to/ninehertz-app
   (or drag the folder into the terminal window after typing "cd ")

3. Start the app:
   node server.js

4. Open your browser and go to:
   http://localhost:3000

5. Paste your OpenAI API key, add/edit keywords, click Run scan.

6. To stop the app, press Ctrl+C in the terminal.

## Notes
- No internet needed except for OpenAI API calls
- No packages to install — uses Node.js built-ins only
- Your API key is never saved anywhere
