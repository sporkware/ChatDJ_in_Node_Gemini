/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import express from 'express';
import expressWs from 'express-ws';
import { GoogleGenAI } from '@google/genai';
import { Buffer } from 'buffer';
import http from 'http';

// Polyfill atob and btoa which are not available in Node.js by default
global.atob = (str) => Buffer.from(str, 'base64').toString('binary');
global.btoa = (str) => Buffer.from(str, 'binary').toString('base64');

const app = express();
const port = process.env.PORT || 3000;

// Create an HTTP server from the Express app
const server = http.createServer(app);

// Apply express-ws to the Express app and server
expressWs(app, server);

// The Lyria model for realtime generation.
const LYRIA_MODEL = 'lyria';

if (!process.env.GEMINI_API_KEY) {
  throw new Error('GEMINI_API_KEY environment variable is not set.');
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

// Serve the static frontend files from the current directory.
app.use(express.static('.'));

app.ws('/api/music', (ws, req) => {
  console.log('WebSocket connection established.');

  let session = null;
  let sessionPromise = null;

  const connectToGoogle = async () => {
    try {
      console.log('Connecting to Google Lyria service...');
      session = await ai.live.music.connect({
        model: LYRIA_MODEL,
        callbacks: {
          onmessage: (serverMessage) => {
            if (ws.readyState === 1) { // 1 === OPEN
              ws.send(JSON.stringify({ type: 'google-message', payload: serverMessage }));
            }
          },
          onerror: (error) => {
            console.error('Google API Error:', error);
            if (ws.readyState === 1) {
              ws.send(JSON.stringify({ type: 'google-error', payload: 'Connection error with Google service.' }));
            }
          },
          onclose: () => {
            console.log('Google API connection closed.');
             if (ws.readyState === 1) {
              ws.send(JSON.stringify({ type: 'google-close', payload: 'Connection closed with Google service.' }));
            }
          },
        },
      });
      console.log('Successfully connected to Google Lyria service.');
    } catch (error) {
      console.error('Failed to connect to Google:', error);
      if (ws.readyState === 1) {
        const errorMessage = JSON.stringify({ type: 'error', payload: 'Failed to establish session with Google. Please check your API key and server logs for more details.' });
        // Send the error message and then close the connection in the callback
        // to ensure the message is sent before the socket is closed.
        ws.send(errorMessage, (err) => {
          if (err) {
            console.error('Failed to send error message to client:', err);
          }
          ws.close();
        });
      } else {
        // If socket is not open, just close it.
        ws.close();
      }
    }
  };

  sessionPromise = connectToGoogle();

  ws.on('message', async (msg) => {
    try {
      const message = JSON.parse(msg.toString());
      
      if (!session) {
        await sessionPromise;
      }
      if (!session) {
         console.error('Session not available.');
         ws.send(JSON.stringify({ type: 'error', payload: 'Server session not available.' }));
         return;
      }

      switch (message.type) {
        case 'setWeightedPrompts':
          await session.setWeightedPrompts(message.payload);
          break;
        case 'play':
          session.play();
          break;
        case 'pause':
          session.pause();
          break;
        case 'stop':
            session.stop();
            break;
        default:
          console.log('Unknown message type received from client:', message.type);
      }
    } catch (error) {
      console.error('Error processing client message:', error);
      ws.send(JSON.stringify({ type: 'error', payload: 'Error processing your request on the server.' }));
    }
  });

  ws.on('close', () => {
    console.log('WebSocket connection closed.');
    if (session) {
      session.stop();
      session = null;
    }
  });
});

server.listen(port, () => {
  console.log(`PromptDJ server with API proxy listening on http://localhost:${port}`);
});