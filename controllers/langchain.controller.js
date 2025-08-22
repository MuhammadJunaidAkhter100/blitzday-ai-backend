import httpStatusCodes from "http-status-codes";
import ApiResponse from "../utils/ApiResponse.js";
//import Logger from "../config/logger.js";
import fs, { truncate } from "fs";
import path from "path";

import { ChatOpenAI } from "@langchain/openai";
import {
  ChatPromptTemplate,
  HumanMessagePromptTemplate,
  SystemMessagePromptTemplate
} from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { OpenAIEmbeddings } from "@langchain/openai";
import { MongoDBAtlasVectorSearch } from "@langchain/community/vectorstores/mongodb_atlas";
import {
  RunnablePassthrough,
  RunnableSequence,
} from "@langchain/core/runnables";
import { formatDocumentsAsString } from "langchain/util/document";

import { PDFLoader } from "langchain/document_loaders/fs/pdf";
import { TextLoader } from "langchain/document_loaders/fs/text";
import { PPTXLoader } from "langchain/document_loaders/fs/pptx";
import { DocxLoader } from "langchain/document_loaders/fs/docx";
import { JSONLoader } from "langchain/document_loaders/fs/json";

import { CharacterTextSplitter } from "langchain/text_splitter";

import { LinkedinProfile, customParseJSON, extractValues, generateUniqueFileName, getMongoVectorStoredCollection } from "../utils/methods.js";
import { ApiError } from "../utils/ApiError.js";
import documentsController from "./documents.controller.js";

import { userModel } from "../models/user.model.js";
import { trackerModel } from "../models/tracker.model.js";
import { Types } from "mongoose";
import { RANDOM_SENTENCES } from "../utils/Constants.js";

const __dirname = import.meta.dirname;


const splitter = new CharacterTextSplitter({
  chunkSize: 1000,
  chunkOverlap: 150,
});

const getSalesPitch = async (req, res) => {
  const phrase = req.body.phrase;
  if (!phrase) {
    throw new ApiError(
      httpStatusCodes.UNPROCESSABLE_ENTITY,
      "phrase is required",
      httpStatusCodes.UNPROCESSABLE_ENTITY
    );
  }

  const user = await userModel.findOne({ email: req.email });

  if (user.role === 'teamMember') {
    req.email = user.ownerCompanyEmail;
  }

  const embeddings = new OpenAIEmbeddings();
  const { collection, client } = getMongoVectorStoredCollection();
  const vectorStore = new MongoDBAtlasVectorSearch(embeddings, {
    collection,
    indexName: 'vector_index'
  });

  const vectorStoreRetriever = vectorStore.asRetriever({
    searchType: "mmr",
    searchKwargs: {
      fetchK: 20,
      lambda: 0.1
    },
    filter: { postFilterPipeline: [{ $match: { email: req.email } }] }
  });

  const outputParser = new StringOutputParser();
  const relevantDocuments = await vectorStoreRetriever.getRelevantDocuments(phrase);
  let answer = '-';

  if (relevantDocuments?.length > 0) {
    const userInfo = extractValues(phrase);
    let jobTitle;

    if (userInfo?.length > 1) {
      jobTitle = await LinkedinProfile(`site:linkedin.com/in/ AND ${userInfo[1]} AND ${userInfo[0]}`);
    }

    const SYSTEM_TEMPLATE = `As an AI assistant you provide an email based on the given context, ensuring accuracy and brifness. 

          You always follow these guidelines:

          ${jobTitle && (`- ${userInfo[0]} is working as JobTitle:${jobTitle} in ${userInfo[1]}. So explain the product according to job title. So this person understands product easily`)}
          -If you have no information just reply with empty string, don't built up answer on your own
          -Answer should be in html markup inside div tags, use <br> instead on "\n" for line breaks
          -Strictly follow the email template
          -Do not use acronyms for companies at any cost, Always use full name of companies on every occurance
          ${jobTitle && `-Start the email by Hi customer first name and then saying "As ${jobTitle} we understand you are trying to ...."`}
          -Add four to five sentence in start about problem/industry etc., so the reader keeps reading further.
          -Body:
            •	No Big long dense blocks of text, instead use bullets, with a short, sharp headings
            •	no more than a (short) sentence
            •	consistent in style
            •	related to each other
            •	under 6 per list.
            •	11-14 word sentences ideal. Only a few sentences that are long, which shouldn’t exceed 22 words.
            • Add minimum two to three sentences (only if example is present in given context) to explain the solution provided already to a company like this with same type of business.
          -Use Sub-Heading if needed.
          -Add "Please send me some dates and times that work for you for a conversation" at end before regards without bullet

          This is a an example pitch email:

          Hi Customer X, 
          Are your SOC Analysts struggling with manual threat analysis? In retail, it is complicated to provide multi-channel experience for your customers with legacy infrastructure.
          With Splunk’s Cloud Platform, you can:
            •	Maximize insights you gain from detection use cases
            •	3x Faster threat response times
            •	Utilize team capacity for higher-value tasks

          We have helped numerous customers like you tackle their SOC challenges. We enabled retail giant, Carrefour to scale its e-commerce sales to new countries by managing their rising amounts of logs. 
          You can read about it here.
          Please send me some dates and times that work for you for a conversation

          Regards,
          [Your Name]

          -Response should be in above format with appropriate html tags for line break, unordered list etc as this response will be served as html
          ------------
          {context}`

    const messages = [
      SystemMessagePromptTemplate.fromTemplate(SYSTEM_TEMPLATE),
      HumanMessagePromptTemplate.fromTemplate("{question}"),
    ];
    const prompt = ChatPromptTemplate.fromMessages(messages);

    const chatModel = new ChatOpenAI({
      openAIApiKey: process.env.OPENAI_API_KEY
    });

    const llmChain = RunnableSequence.from([
      {
        context: vectorStoreRetriever.pipe(formatDocumentsAsString),
        question: new RunnablePassthrough(),
      },
      prompt,
      chatModel,
      outputParser,
    ]);

    answer = await llmChain.stream(phrase);

    for await (const chunk of answer) {
      res.write(`${chunk}`)
    }

    await client.close();
    res.end();
  } else {
    res.write("-");
    res.end();
  }
}

const getOpenAIResponse = async (req, res) => {
  //Logger.info("LangChainController:getOpenAIResponse(): - start");

  let { question } = req.params;
  if (!question) {
    throw new ApiError(
      httpStatusCodes.UNPROCESSABLE_ENTITY,
      "question is required",
      httpStatusCodes.UNPROCESSABLE_ENTITY
    );
  }

  const user = await userModel.findOne({ email: req.email });

  if (user.role === 'teamMember') {
    req.email = user.ownerCompanyEmail;
  }

  const embeddings = new OpenAIEmbeddings();
  const { collection, client } = getMongoVectorStoredCollection();
  const vectorStore = new MongoDBAtlasVectorSearch(embeddings, {
    collection,
    indexName: 'vector_index'
  });

  const vectorStoreRetriever = vectorStore.asRetriever({
    searchType: "mmr",
    searchKwargs: {
      fetchK: 20,
      lambda: 0.1
    },
    filter: { postFilterPipeline: [{ $match: { email: req.email } }] }
  });

  //question = question.replace(/\b(you|your|yours)\b/gi, user.companyName);
  const relevantDocuments = await vectorStoreRetriever.getRelevantDocuments(question);

  let answer = '-';
  if (relevantDocuments?.length > 0) {
    const outputParser = new StringOutputParser();

    const SYSTEM_TEMPLATE = `As an AI assistant you provide answers based on the given context, ensuring accuracy and brifness. 

          You always follow these guidelines:

          -Answer should be in html markup unordered list, Each sentence as a single list item
          -Words in list item sentences should have spaces between them
          -If the answer isn't available within the context, reply with "-"
          -Otherwise, answer to your best capability, refering to source of documents provided
          -Only use examples if explicitly requested
          -Do not introduce examples outside of the context
          -Do not answer if context is absent
          -Do not include links
          -Limit responses to three or four sentences for clarity and conciseness
          ------------
          {context}
    `

    const messages = [
      SystemMessagePromptTemplate.fromTemplate(SYSTEM_TEMPLATE),
      HumanMessagePromptTemplate.fromTemplate("{question}"),
    ];
    const prompt = ChatPromptTemplate.fromMessages(messages);

    const chatModel = new ChatOpenAI({
      openAIApiKey: process.env.OPENAI_API_KEY
    });

    const llmChain = RunnableSequence.from([
      {
        context: vectorStoreRetriever.pipe(formatDocumentsAsString),
        question: new RunnablePassthrough(),
      },
      prompt,
      chatModel,
      outputParser,
    ]);

    answer = await llmChain.invoke(question);
  }

  await client.close();
  ApiResponse.result(res, { answer }, httpStatusCodes.OK);

  //Logger.info("LangChainController:getOpenAIResponse(): - end");
};

const uploadeSinglePdfToVectorDb = async (req, res) => {
  //Logger.info("LangChainController:uploadeSinglePdfToVectorDb(): - start");

  if (!req.file) {
    throw new ApiError(
      httpStatusCodes.UNPROCESSABLE_ENTITY,
      "No file attached",
      httpStatusCodes.UNPROCESSABLE_ENTITY
    );
  }

  const document = await documentsController.insertSingleDocument(
    req.file.originalname,
    req.file.mimetype,
    req.email
  );

  const filePath = `./uploads/${req.file.filename}`;
  let loader;

  switch (req.file.mimetype) {
    case 'application/pdf':
      loader = new PDFLoader(filePath)
      break;
    case 'text/plain':
      loader = new TextLoader(filePath)
      break;
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      loader = new DocxLoader(filePath)
      break;
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      loader = new PPTXLoader(filePath)
      break;
  }

  const docs = await loader.load();

  const documents = await splitter.splitDocuments(docs);
  const embeddings = new OpenAIEmbeddings();
  const { collection, client } = getMongoVectorStoredCollection();

  if (documents?.length > 0) {
    documents?.map((item) => {
      item.metadata.documentId = document.id;
      item.metadata.email = req.email;
    });
  }

  await MongoDBAtlasVectorSearch.fromDocuments(documents, embeddings, {
    collection,
  });

  fs.unlink(filePath, () => { });
  await client.close();
  ApiResponse.result(res, { status: "uploaded" }, httpStatusCodes.OK);

  //Logger.info("LangChainController:uploadeSinglePdfToVectorDb(): - end");
};

const uploadeMultiplePdfsToVectorDb = async (req, res) => {
  //Logger.info("LangChainController:uploadeMultiplePdfsToVectorDb(): - start");

  if (!req.files) {
    throw new ApiError(
      httpStatusCodes.UNPROCESSABLE_ENTITY,
      "No files attached",
      httpStatusCodes.UNPROCESSABLE_ENTITY
    );
  }

  const multipleDocsPayload = req?.files?.map(item => {
    return {
      name: item.originalname,
      type: item.mimetype,
      userEmail: req.email
    }
  })

  const uploadedDocuments = await documentsController.insertMultipleDocuments(multipleDocsPayload);
  let loadedDocuments = [];
  let i = 0;

  for (let file of req.files) {
    const filePath = `./uploads/${file.filename}`;
    let loader;

    switch (file.mimetype) {
      case 'application/pdf':
        loader = new PDFLoader(filePath)
        break;
      case 'text/plain':
        loader = new TextLoader(filePath)
        break;
      case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
        loader = new DocxLoader(filePath)
        break;
      case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
        loader = new PPTXLoader(filePath)
        break;
    }

    const docs = await loader.load();
    if (docs?.length > 0) {
      docs?.map((item) => {
        item.metadata.documentId = uploadedDocuments[i]?.id;
        item.metadata.email = req.email;
      });
    }

    loadedDocuments = [...loadedDocuments, ...docs];
    i += 1;
  }

  const documents = await splitter.splitDocuments(loadedDocuments);
  const embeddings = new OpenAIEmbeddings();
  const { collection, client } = getMongoVectorStoredCollection();

  await MongoDBAtlasVectorSearch.fromDocuments(documents, embeddings, {
    collection,
  });

  req.files.forEach((file) => {
    const filePath = `./uploads/${file.filename}`;
    fs.unlink(filePath, () => { });
  });

  await client.close();
  ApiResponse.result(res, { status: "uploaded" }, httpStatusCodes.OK);

  //Logger.info("LangChainController:uploadeMultiplePdfsToVectorDb(): - end");
};

const getAllDocuments = async (req, res) => {
  //Logger.info("LangChainController:getAllDocuments(): - start");

  const documents = await documentsController.getAllDocuments(req.email);

  ApiResponse.result(res, { documents }, httpStatusCodes.OK);

  //Logger.info("LangChainController:getAllDocuments(): - end");
};

const deleteDocument = async (req, res) => {
  const { documentId } = req.body;

  if (!documentId) {
    throw new ApiError(
      httpStatusCodes.UNPROCESSABLE_ENTITY,
      "Document Id is required",
      httpStatusCodes.UNPROCESSABLE_ENTITY
    );
  }

  await documentsController.deleteDocument(documentId);

  const { collection, client } = getMongoVectorStoredCollection();
  await collection.deleteMany({ documentId })

  await client.close();
  ApiResponse.result(res, { isDeleted: true }, httpStatusCodes.OK);
};

const getQuestionsFromPhrase = async (req, res) => {

  const { phrase } = req.params;
  if (!phrase) {
    throw new ApiError(
      httpStatusCodes.UNPROCESSABLE_ENTITY,
      "phrase is required",
      httpStatusCodes.UNPROCESSABLE_ENTITY
    );
  }

  const chatModel = new ChatOpenAI({
    openAIApiKey: process.env.OPENAI_API_KEY
  });

  const answer = await chatModel.invoke(`Task: Add punctuation in following Raw Text

    ${phrase}
  `);

  ApiResponse.result(res, { answer: answer.content }, httpStatusCodes.OK);
};

const uploadeJSONToVectorDb = async (req, res) => {
  const json = req.body.jsonContent;
  const email = req.body.email;

  if (!json) {
    throw new ApiError(
      httpStatusCodes.UNPROCESSABLE_ENTITY,
      "No Json is provided",
      httpStatusCodes.UNPROCESSABLE_ENTITY
    );
  }

  const uniqueFileName = generateUniqueFileName();
  const staticPath = __dirname?.split("/");
  staticPath?.pop();
  const dir = path.join(staticPath?.join('/'), `/uploads/${uniqueFileName}`);

  fs.writeFile(dir, JSON.stringify(json), async (err, data) => {
    if (err) {
      throw new ApiError(
        httpStatusCodes.UNPROCESSABLE_ENTITY,
        "Error in Json file processing",
        httpStatusCodes.UNPROCESSABLE_ENTITY
      );
    } else {
      const loader = new TextLoader(dir)
      const docs = await loader.load();
      const documents = await splitter.splitDocuments(docs);
      const embeddings = new OpenAIEmbeddings();
      const { collection, client } = getMongoVectorStoredCollection(true);

      if (documents?.length > 0) {
        documents?.map((item) => {
          item.metadata.email = email;
        });
      }

      await MongoDBAtlasVectorSearch.fromDocuments(documents, embeddings, {
        collection,
      });


      fs.unlink(dir, () => { });
      await client.close();
      ApiResponse.result(res, { status: "uploaded" }, httpStatusCodes.OK);
    }
  });
};

const getAnswersFromTranscripts = async (req, res) => {
  let { question } = req.body;

  if (!question) {
    throw new ApiError(
      httpStatusCodes.UNPROCESSABLE_ENTITY,
      "question is required",
      httpStatusCodes.UNPROCESSABLE_ENTITY
    );
  }

  const embeddings = new OpenAIEmbeddings();
  const { collection, client } = getMongoVectorStoredCollection(true);
  const vectorStore = new MongoDBAtlasVectorSearch(embeddings, {
    collection,
    indexName: 'json_index'
  });

  const vectorStoreRetriever = vectorStore.asRetriever({
    searchType: "mmr",
    searchKwargs: {
      fetchK: 20,
      lambda: 0.1
    },
    filter: { postFilterPipeline: [{ $match: { email: req.email } }] }
  });

  const relevantDocuments = await vectorStoreRetriever.getRelevantDocuments(question);

  let answer = '-';
  if (relevantDocuments?.length > 0) {
    const outputParser = new StringOutputParser();

    const SYSTEM_TEMPLATE = `As an AI assistant you provide answers based on the given context, ensuring accuracy and brifness. 

          You always follow these guidelines:

          -Answer should be from the context and in plain text with descriptive wordings
          -Words should have spaces between them
          -Otherwise, answer to your best capability, refering to source of documents provided
          -Do not introduce examples outside of the context
          -Do not answer if context is absent
          -Limit responses to three or four sentences for clarity and conciseness
          ------------
          {context}
    `

    const messages = [
      SystemMessagePromptTemplate.fromTemplate(SYSTEM_TEMPLATE),
      HumanMessagePromptTemplate.fromTemplate("{question}"),
    ];
    const prompt = ChatPromptTemplate.fromMessages(messages);

    const chatModel = new ChatOpenAI({
      openAIApiKey: process.env.OPENAI_API_KEY
    });

    const llmChain = RunnableSequence.from([
      {
        context: vectorStoreRetriever.pipe(formatDocumentsAsString),
        question: new RunnablePassthrough(),
      },
      prompt,
      chatModel,
      outputParser,
    ]);

    answer = await llmChain.invoke(question);
  }

  await client.close();
  ApiResponse.result(res, { answer }, httpStatusCodes.OK);
};

const getSentencesFromTranscripts = async (req, res) => {
  const { name, description, examples } = req.body;

  if (!name || !examples) {
    throw new ApiError(
      httpStatusCodes.BAD_REQUEST,
      "Missing required information",
      httpStatusCodes.BAD_REQUEST
    );
  }

  const question = `what do you know about ${name} or ${description} from given context ?`

  const embeddings = new OpenAIEmbeddings();
  const { collection, client } = getMongoVectorStoredCollection(true);
  const vectorStore = new MongoDBAtlasVectorSearch(embeddings, {
    collection,
    indexName: 'json_index'
  });

  const vectorStoreRetriever = vectorStore.asRetriever({
    searchType: "mmr",
    searchKwargs: {
      fetchK: 2,
      lambda: 0.1
    },
    filter: { postFilterPipeline: [{ $match: { email: req.email } }] }
  });

  const relevantDocuments = await vectorStoreRetriever.getRelevantDocuments(question);
  const chatModel = new ChatOpenAI({
    openAIApiKey: process.env.OPENAI_API_KEY
  });

  let taggingSentences = [];
  if (relevantDocuments?.length > 0) {

    const outputParser = new StringOutputParser();
    const SYSTEM_TEMPLATE = `As an AI assistant you provide answer based on the given context, ensuring accuracy. 

          You always follow these guidelines:

          -Response should contain 3 long paragraphs seperated by $$, each with exactly 4 sentences and exactly 50 words
          -Paragraphs should be in enclosed in <p> tag and should not be empty
          -Make sure to seperate out paragraphs on the basis of $$, in the end there should be 3 paragraphs
          -Sentences in paragraphs should be a complete sentence
          -Generate answers only from the context provided, If you don't find anything from context return empty paragraph
          -Also return the speaker name by enclosing in double curly braces ({{}}) in each paragraph
          -Eclose some sentences in <b> (bold) tag
          -rephrase extracted content into better long paragraphs
          -Don't give answers from your knowledge, only use below context provided
          
          You have to search sentences like these:
          ${examples?.join('. ')}
          ------------
          {context}
    `

    const messages = [
      SystemMessagePromptTemplate.fromTemplate(SYSTEM_TEMPLATE),
      HumanMessagePromptTemplate.fromTemplate("{question}"),
    ];
    const prompt = ChatPromptTemplate.fromMessages(messages);
    const llmChain = RunnableSequence.from([
      {
        context: vectorStoreRetriever.pipe(formatDocumentsAsString),
        question: new RunnablePassthrough(),
      },
      prompt,
      chatModel,
      outputParser,
    ]);

    const answer = await llmChain.invoke(question);
    taggingSentences = answer?.replace(/\n/g, '');
    taggingSentences = taggingSentences?.split('$$');

    taggingSentences = taggingSentences?.map((item, index) => {
      return {
        text: item,
        id: index
      }
    });
  }

  const randomSentenceIndex = Math.floor(Math.random() * RANDOM_SENTENCES.length);
  const sentence = RANDOM_SENTENCES[randomSentenceIndex];

  const randomIndex = Math.floor(Math.random() * (taggingSentences?.length + 1));
  taggingSentences?.splice(randomIndex, 0, {
    text: sentence,
    id: 99
  });

  await client.close();
  ApiResponse.result(res, { taggingSentences }, httpStatusCodes.OK);
};

const getTrackerResultsFromTranscripts = async (req, res) => {
  const { id } = req.params;

  if (!id) {
    throw new ApiError(
      httpStatusCodes.BAD_REQUEST,
      "Tracker id is requrired",
      httpStatusCodes.BAD_REQUEST
    );
  }

  const tracker = await trackerModel.findOne({ _id: new Types.ObjectId(id) });

  if (!tracker) {
    throw new ApiError(
      httpStatusCodes.NOT_FOUND,
      "No tracker found with this Id",
      httpStatusCodes.NOT_FOUND
    );
  }

  const question = `please list all detail about ${tracker.name} or ${tracker.description} from given context.`

  const embeddings = new OpenAIEmbeddings();
  const { collection, client } = getMongoVectorStoredCollection(true);
  const vectorStore = new MongoDBAtlasVectorSearch(embeddings, {
    collection,
    indexName: 'json_index'
  });

  const vectorStoreRetriever = vectorStore.asRetriever({
    searchType: "mmr",
    searchKwargs: {
      fetchK: 10,
      lambda: 0.1
    },
    filter: { postFilterPipeline: [{ $match: { email: req.email } }] }
  });

  const relevantDocuments = await vectorStoreRetriever.getRelevantDocuments(question);

  let answer = "[]";
  if (relevantDocuments?.length > 0) {
    const outputParser = new StringOutputParser();
    const SYSTEM_TEMPLATE = `As an AI assistant you provide answer based on the given context, ensuring accuracy. 

          You always follow these guidelines:

          -Don't give answers out of context, I need no information from your dataset, just give answers from given context
          -Don't skip even a single occurrence of the required information from given context
          -Answer should be a json array
          -Single array item should have an answer field and one speaker field (who said that answer)
          -Each array item answer field should be a descriptive sentences
          
          You have to search sentences like these:
          ${tracker?.examples?.join('. ')}
          ------------
          {context}
    `

    const messages = [
      SystemMessagePromptTemplate.fromTemplate(SYSTEM_TEMPLATE),
      HumanMessagePromptTemplate.fromTemplate("{question}"),
    ];
    const prompt = ChatPromptTemplate.fromMessages(messages);

    const chatModel = new ChatOpenAI({
      openAIApiKey: process.env.OPENAI_API_KEY
    });

    const llmChain = RunnableSequence.from([
      {
        context: vectorStoreRetriever.pipe(formatDocumentsAsString),
        question: new RunnablePassthrough(),
      },
      prompt,
      chatModel,
      outputParser,
    ]);

    answer = await llmChain.invoke(question);
  }

  await client.close();
  let response = customParseJSON(answer || "");
  response = Array.isArray(response) ? response?.filter(item => (item?.word || item?.answer)?.split(' ')?.length >= 3) : response;

  ApiResponse.result(res, { trackerDetails: { answer: response, tracker } }, httpStatusCodes.OK);
};

export default {
  getOpenAIResponse,
  uploadeSinglePdfToVectorDb,
  uploadeMultiplePdfsToVectorDb,
  getAllDocuments,
  deleteDocument,
  getQuestionsFromPhrase,
  getSalesPitch,
  uploadeJSONToVectorDb,
  getAnswersFromTranscripts,
  getSentencesFromTranscripts,
  getTrackerResultsFromTranscripts
};
