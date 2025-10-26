
const express = require('express');
const fs = require('fs');
const readline = require('readline');
const { Pool } = require('pg');
const format = require('pg-format');
require('dotenv').config();

const app = express();
const PORT = 3000;

const pool = new Pool({
  user: process.env.PG_USER,
  host: process.env.PG_HOST,
  database: process.env.PG_DATABASE,
  password: process.env.PG_PASSWORD,
  port: process.env.PG_PORT,
});

function setNestedProperty(obj, path, value) {
  const keys = path.split('.');
  let current = obj;

  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (!current[key]) {
      current[key] = {};
    }
    current = current[key];
  }
  
  const finalKey = keys[keys.length - 1];
  if (finalKey === 'age') {
    current[finalKey] = parseInt(value, 10);
  } else {
    current[finalKey] = value;
  }
}

async function insertBatch(records) {
  if (records.length === 0) return;

  const client = await pool.connect();

  try {
    const transformedData = records.map(record => {
      const name = `${record.name?.firstName || ''} ${record.name?.lastName || ''}`.trim();
      
      const age = parseInt(record.age, 10);
      if (isNaN(age)) {
        console.warn(`Skipping record with invalid age: ${record.age}`);
        return null;
      }

      const address = record.address ? JSON.stringify(record.address) : null;
      
      const additional_info = {};
      for (const key in record) {
        if (key !== 'name' && key !== 'age' && key !== 'address') {
          additional_info[key] = record[key];
        }
      }

      return [name, age, JSON.stringify(additional_info), address];

    }).filter(Boolean);

    if (transformedData.length === 0) {
        console.log('Batch was empty after validation.');
        return;
    }

    const queryText = format(`
      INSERT INTO public.users (name, age, additional_info, address)
      VALUES %L
    `, transformedData);

    await client.query(queryText);
    
    console.log(`Successfully inserted batch of ${transformedData.length} records.`);

  } catch (e) {
    console.error('Error inserting batch.', e);
  } finally {
    client.release();
  }
}

async function generateAgeReport() {
  console.log('\n Generating Age Distribution Report');
  try {
    const query = `
      SELECT
        COUNT(*) AS total,
        COUNT(CASE WHEN age < 20 THEN 1 END) AS "< 20",
        COUNT(CASE WHEN age >= 20 AND age <= 40 THEN 1 END) AS "20 to 40",
        COUNT(CASE WHEN age > 40 AND age <= 60 THEN 1 END) AS "40 to 60",
        COUNT(CASE WHEN age > 60 THEN 1 END) AS "> 60"
      FROM public.users;
    `;
    const result = await pool.query(query);
    const stats = result.rows[0];
    const total = parseInt(stats.total, 10);

    if (total === 0) {
      console.log("No data in database to generate report.");
      return;
    }

    const dist = {
      "< 20": (parseInt(stats["< 20"], 10) / total * 100).toFixed(2),
      "20 to 40": (parseInt(stats["20 to 40"], 10) / total * 100).toFixed(2),
      "40 to 60": (parseInt(stats["40 to 60"], 10) / total * 100).toFixed(2),
      "> 60": (parseInt(stats["> 60"], 10) / total * 100).toFixed(2),
    };

    console.log('"Age-Group","% Distribution"');
    console.log(`"< 20","${dist['< 20']}"`);
    console.log(`"20 to 40","${dist['20 to 40']}"`);
    console.log(`"40 to 60","${dist['40 to 60']}"`);
    console.log(`"> 60","${dist['> 60']}"`);

  } catch (e) {
    console.error('Error generating age report:', e);
  }
}

app.post('/upload', async (req, res) => {
  console.log('Starting CSV upload process...');
  
  const filePath = process.env.CSV_FILE_PATH;
  let headers = [];
  let batch = [];
  const BATCH_SIZE = 1000;
  let isFirstLine = true;

  const fileStream = fs.createReadStream(filePath);
  
  const rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity
  });

  rl.on('line', async (line) => {
    if (isFirstLine) {
      headers = line.split(',');
      isFirstLine = false;
    } else {
      const values = line.split(',');
      const record = {};
      
      for (let i = 0; i < headers.length; i++) {
        setNestedProperty(record, headers[i], values[i]);
      }
      
      batch.push(record);

      if (batch.length >= BATCH_SIZE) {
        rl.pause();
        await insertBatch(batch);
        batch = [];
        rl.resume();
      }
    }
  });

  rl.on('close', async () => {
    try {
      if (batch.length > 0) {
        await insertBatch(batch);
      }
      
      
      await generateAgeReport();
      
      res.status(200).send('Upload and processing complete. Check console for report.');
    
    } catch (e) {
      console.error('Error in final processing:', e);
      res.status(500).send('An error occurred during the final processing step.');
    }
  });

  rl.on('error', (err) => {
    console.error('Error reading file:', err);
    res.status(500).send('Error reading CSV file.');
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`To start, send a POST request to http://localhost:${PORT}/upload`);
});