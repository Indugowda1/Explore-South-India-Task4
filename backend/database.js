const Database = require("better-sqlite3");
const path = require("path");

// Create or open the database
const db = new Database(
    path.join(__dirname, "destinations.db")
);

// Enable foreign keys
db.pragma("foreign_keys = ON");

// Create destinations table
db.exec(`
    CREATE TABLE IF NOT EXISTS destinations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        state TEXT NOT NULL,
        image TEXT,
        map_link TEXT,
        description TEXT,
        attraction1_name TEXT,
        attraction1_link TEXT,
        attraction2_name TEXT,
        attraction2_link TEXT,
        attraction3_name TEXT,
        attraction3_link TEXT
    )
`);

// Add missing columns safely
const newColumns = [
    ["map_link", "TEXT"],
    ["description", "TEXT"],
    ["attraction1_name", "TEXT"],
    ["attraction1_link", "TEXT"],
    ["attraction2_name", "TEXT"],
    ["attraction2_link", "TEXT"],
    ["attraction3_name", "TEXT"],
    ["attraction3_link", "TEXT"]
];

for (const [columnName, columnType] of newColumns) {
    const columns = db.prepare(
        "PRAGMA table_info(destinations)"
    ).all();

    if (!columns.some(column => column.name === columnName)) {
        db.exec(
            `ALTER TABLE destinations ADD COLUMN ${columnName} ${columnType}`
        );
    }
}

// Add initial destinations if the table is empty
const result = db.prepare(
    "SELECT COUNT(*) AS count FROM destinations"
).get();

if (result.count === 0) {
    const insert = db.prepare(`
        INSERT INTO destinations (name, state)
        VALUES (?, ?)
    `);

    const initialDestinations = [
        ["Ballari", "Karnataka"],
        ["Bengaluru", "Karnataka"],
        ["Hyderabad", "Telangana"],
        ["Tirupati", "Andhra Pradesh"],
        ["Hampi", "Karnataka"],
        ["Mysuru", "Karnataka"]
    ];

    const insertMany = db.transaction((destinations) => {
        for (const destination of destinations) {
            insert.run(...destination);
        }
    });

    insertMany(initialDestinations);
}

// Default Google Maps links
const mapLinks = [
    ["Ballari", "https://www.google.com/maps/search/?api=1&query=Ballari+Karnataka"],
    ["Bengaluru", "https://www.google.com/maps/search/?api=1&query=Bengaluru+Karnataka"],
    ["Hyderabad", "https://www.google.com/maps/search/?api=1&query=Hyderabad+Telangana"],
    ["Tirupati", "https://www.google.com/maps/search/?api=1&query=Tirupati+Andhra+Pradesh"],
    ["Hampi", "https://www.google.com/maps/search/?api=1&query=Hampi+Karnataka"],
    ["Mysuru", "https://www.google.com/maps/search/?api=1&query=Mysuru+Karnataka"]
];

// Update missing map links
const updateMapLink = db.prepare(`
    UPDATE destinations
    SET map_link = ?
    WHERE name = ? AND (map_link IS NULL OR map_link = '')
`);

const updateLinks = db.transaction((links) => {
    for (const [name, link] of links) {
        updateMapLink.run(link, name);
    }
});

updateLinks(mapLinks);

// Task 4: Create users table
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL
    )
`);

// Task 4: Create personal travel plans table
db.exec(`
    CREATE TABLE IF NOT EXISTS travel_plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        destination_id INTEGER NOT NULL,
        notes TEXT DEFAULT '',
        travel_date TEXT,
        FOREIGN KEY (user_id)
            REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (destination_id)
            REFERENCES destinations(id) ON DELETE CASCADE
    )
`);

module.exports = db;
