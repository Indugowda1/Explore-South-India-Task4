South India Destinations REST API

About the Project

This project is a REST API built using Node.js and Express.js to manage South India destinations.

Technologies Used

- Node.js
- Express.js
- JavaScript

Features

- GET: Retrieve all destinations or a destination by ID.
- POST: Add a new destination.
- PUT: Update an existing destination.
- DELETE: Delete a destination.
- Returns appropriate HTTP status codes.
- Uses JSON for requests and responses.

How to Run the Project

1. Open the backend folder in VS Code.

2. Install dependencies:
   
   "npm install"

3. Start the server:
   
   "node server.js"

4. Open the API using:
   
   "http://localhost:3000/api/destinations"

API Endpoints

Method| Endpoint| Purpose
GET| "/api/destinations"| Get all destinations
GET| "/api/destinations/:id"| Get one destination
POST| "/api/destinations"| Add a destination
PUT| "/api/destinations/:id"| Update a destination
DELETE| "/api/destinations/:id"| Delete a destination

HTTP Status Codes

- 200 – Success
- 201 – Created
- 400 – Bad Request
- 404 – Destination Not Found

Testing

All API operations were tested using Postman.