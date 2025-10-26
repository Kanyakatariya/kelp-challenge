# Kelp CSV Upload Challenge

This is a high-performance Node.js application that parses a CSV file and bulk-inserts its contents into a PostgreSQL database.

## How to Run
1.  Install dependencies: `npm install`
2.  Set up your `.env` file with PostgreSQL credentials.
3.  Start the server: `node index.js`
4.  Trigger the upload (in a new terminal): `curl -Method POST http://localhost:3000/upload`

## Assumptions Made
As required by the challenge, here are my assumptions:

* The `name` field is a combination of `name.firstName` and `name.lastName`.
* Any CSV columns *not* related to `name`, `age`, or `address` are stored in the `additional_info` JSONB column.
* The `age` value in the CSV is assumed to be a number. Invalid non-numeric ages are skipped during insertion.
* The solution uses a high-performance bulk-insert query (`pg-format`) to meet the "Good code performance" requirement, as this is far more efficient than single-row inserts.