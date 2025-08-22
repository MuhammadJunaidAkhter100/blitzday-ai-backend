import { MongoClient } from "mongodb";
import { chromium } from 'playwright';
import httpStatusCodes from "http-status-codes";
import puppeteer from 'puppeteer';
import { ApiError } from "./ApiError.js";


export const getMongoVectorStoredCollection = (isJSON) => {
  const client = new MongoClient(process.env.MONGODB_ATLAS_URI || "");
  const namespace = `${process.env.DB}.${isJSON ? 'jsonVectors' : process.env.COLLECTION}`;
  const [dbName, collectionName] = namespace.split(".");
  return {
    collection: client.db(dbName).collection(collectionName),
    client
  }
};

export const generateUniqueFileName = () => {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.-]/g, '');
  return `output_${timestamp}.txt`;
};

export const generateStrongPassword = () => {
  const length = 8;
  const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_";

  let password = "";
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * charset.length);
    password += charset.charAt(randomIndex);
  }

  return password;
}

export const generateRandomToken = (length) => {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let token = '';

  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * characters.length);
    token += characters.charAt(randomIndex);
  }

  return token;
}

export const extractValues = (str) => {
  const regex = /{{(.*?)}}/g;
  const matches = [];
  let match;

  while ((match = regex.exec(str)) !== null) {
    matches?.push(match[1]?.trim());
  }

  return matches;
}

export async function LinkedinProfile(query) {
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1366, height: 768 });

    await page.goto('https://www.google.com');
    await page.fill('textarea[name="q"]', query);
    await page.press('textarea[name="q"]', 'Enter');
    await page.waitForSelector('h3');

    const firstResultUrl = await page.evaluate(() => {
      const firstLink = document?.querySelector('span a');
      return firstLink?.href;
    });

    await browser.close();

    const response = await fetch(`https://nubela.co/proxycurl/api/v2/linkedin?linkedin_profile_url=${firstResultUrl}&use_cache=if-present`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${process.env.NUBELA_TOKEN}`
      }
    });

    const responseData = await response.json();
    return responseData?.occupation;
  } catch (error) {
    browser && await browser.close();
    throw new ApiError(
      httpStatusCodes.BAD_REQUEST,
      "An error occured! please try again later",
      httpStatusCodes.BAD_REQUEST
    );
  }
}

export const formatDuration = (startDate = new Date(), endDate = new Date()) => {
  const start = new Date(startDate);
  const end = new Date(endDate);

  // Calculate the difference in milliseconds
  const diff = end - start;

  // Convert milliseconds to minutes
  const minutes = Math.floor(diff / (1000 * 60));
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  // Format the duration
  let duration = "";
  if (hours > 0) {
    duration += `${hours} hour${hours > 1 ? 's' : ''}`;
  }
  if (remainingMinutes > 0) {
    if (hours > 0) {
      duration += " ";
    }
    duration += `${remainingMinutes} minute${remainingMinutes > 1 ? 's' : ''}`;
  }

  return duration || "0 minutes";
}

export const mergeTranscript = (transcript = []) => {
  let mergedTranscript = [];

  for (let i = 0; i < transcript?.length; i++) {
    let current = transcript[i];

    if (mergedTranscript?.length > 0 && mergedTranscript[mergedTranscript?.length - 1]?.speaker === current?.speaker) {
      mergedTranscript[mergedTranscript.length - 1].word += " " + current?.word;
      mergedTranscript[mergedTranscript.length - 1].time = current?.time;
    } else {
      mergedTranscript.push({ ...current });
    }
  }

  return mergedTranscript;
}

export const customParseJSON = (str = '') => {
  try {
    return JSON.parse(str);
  } catch (e) {
    const cleaned = str?.replace(/```json\s*|\s*```/g, '');
    return JSON.parse(cleaned)
  }
}
