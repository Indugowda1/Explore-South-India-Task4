const express = require("express");
const session = require("express-session");
const dotenv = require("dotenv");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const bcrypt = require("bcryptjs");

dotenv.config({
    path: path.join(__dirname, ".env")
});

const db = require("./database");

const app = express();
const PORT = process.env.PORT || 3000;

const uploadFolder = path.join(__dirname, "..", "uploads");

fs.mkdirSync(uploadFolder, { recursive: true });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session configuration
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        maxAge: 24 * 60 * 60 * 1000
    }
}));

// Admin authentication
function requireAdmin(req, res, next) {
    if (req.session.isAdmin) {
        return next();
    }

    return res.status(401).json({
        message: "Please log in as admin"
    });
}

// User authentication
function requireUser(req, res, next) {
    if (req.session.userId) {
        return next();
    }

    return res.status(401).json({
        message: "Please log in first"
    });
}

// User registration
app.post("/api/user/register", async (req, res) => {
    const { username, password } = req.body;

    if (
        typeof username !== "string" ||
        typeof password !== "string" ||
        username.trim().length < 3 ||
        username.trim().length > 50 ||
        password.length < 8 ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        return res.status(400).json({
            message: "Enter a valid username and password (at least 8 characters)."
        });
    }

    const existing = db.prepare(
        "SELECT id FROM users WHERE username = ?"
    ).get(username.trim());

    if (existing) {
        return res.status(409).json({
            message: "Username already exists"
        });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    try {
        db.prepare(`
            INSERT INTO users (username, password_hash)
            VALUES (?, ?)
        `).run(username.trim(), passwordHash);

        res.status(201).json({
            message: "Registration successful"
        });
    } catch (err) {
        if (err.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({
                message: "Username already exists"
            });
        }

        throw err;
    }
});

// User login
app.post("/api/user/login", async (req, res) => {
    const { username, password } = req.body;

    if (
        typeof username !== "string" ||
        typeof password !== "string"
    ) {
        return res.status(400).json({
            message: "Enter username and password"
        });
    }

    const user = db.prepare(
        "SELECT * FROM users WHERE username = ?"
    ).get(username.trim());

    if (!user) {
        return res.status(401).json({
            message: "Invalid username or password"
        });
    }

    const match = await bcrypt.compare(
        password,
        user.password_hash
    );

    if (!match) {
        return res.status(401).json({
            message: "Invalid username or password"
        });
    }

    req.session.regenerate((err) => {
        if (err) {
            return res.status(500).json({
                message: "Login failed"
            });
        }

        req.session.userId = user.id;
        req.session.username = user.username;

        res.json({
            message: "Login successful",
            username: user.username
        });
    });
});

// User login status
app.get("/api/user/status", (req, res) => {
    res.json({
        loggedIn: Boolean(req.session.userId),
        username: req.session.username || null
    });
});

// User logout
app.post("/api/user/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({
                message: "Logout failed"
            });
        }

        res.json({
            message: "Logged out successfully"
        });
    });
});

// GET personal travel plans
app.get("/api/plans", requireUser, (req, res) => {
    const plans = db.prepare(`
        SELECT
            travel_plans.*,
            destinations.name,
            destinations.state,
            destinations.image
        FROM travel_plans
        JOIN destinations
        ON travel_plans.destination_id = destinations.id
        WHERE travel_plans.user_id = ?
        ORDER BY travel_plans.id DESC
    `).all(req.session.userId);

    res.json(plans);
});

// ADD personal travel plan
app.post("/api/plans", requireUser, (req, res) => {
    const { destination_id, notes, travel_date } = req.body;

    const destination = db.prepare(
        "SELECT id FROM destinations WHERE id = ?"
    ).get(destination_id);

    if (!destination) {
        return res.status(404).json({
            message: "Destination not found"
        });
    }

    if (
        notes !== undefined &&
        (typeof notes !== "string" || notes.length > 1000)
    ) {
        return res.status(400).json({
            message: "Invalid notes"
        });
    }

    const result = db.prepare(`
        INSERT INTO travel_plans
        (user_id, destination_id, notes, travel_date)
        VALUES (?, ?, ?, ?)
    `).run(
        req.session.userId,
        destination.id,
        notes || "",
        travel_date || null
    );

    res.status(201).json({
        message: "Travel plan added successfully",
        id: Number(result.lastInsertRowid)
    });
});

// UPDATE personal travel plan
app.put("/api/plans/:id", requireUser, (req, res) => {
    const { notes, travel_date } = req.body;

    if (
        typeof notes !== "string" ||
        notes.length > 1000
    ) {
        return res.status(400).json({
            message: "Invalid notes"
        });
    }

    const result = db.prepare(`
        UPDATE travel_plans
        SET notes = ?, travel_date = ?
        WHERE id = ? AND user_id = ?
    `).run(
        notes,
        travel_date || null,
        req.params.id,
        req.session.userId
    );

    if (result.changes === 0) {
        return res.status(404).json({
            message: "Travel plan not found"
        });
    }

    res.json({
        message: "Travel plan updated successfully"
    });
});

// DELETE personal travel plan
app.delete("/api/plans/:id", requireUser, (req, res) => {
    const result = db.prepare(`
        DELETE FROM travel_plans
        WHERE id = ? AND user_id = ?
    `).run(req.params.id, req.session.userId);

    if (result.changes === 0) {
        return res.status(404).json({
            message: "Travel plan not found"
        });
    }

    res.json({
        message: "Travel plan deleted successfully"
    });
});

// Image upload settings
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadFolder);
    },
    filename: (req, file, cb) => {
        const extensions = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp"
        };

        const uniqueName =
            Date.now() + "-" +
            Math.round(Math.random() * 1E9) +
            extensions[file.mimetype];

        cb(null, uniqueName);
    }
});

const upload = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error(
                "Only JPG, PNG and WEBP images are allowed."
            ));
        }
    }
});

// Validate Google Maps link
function validMapLink(value) {
    try {
        const url = new URL(value);

        const allowedHosts = [
            "google.com",
            "www.google.com",
            "maps.google.com",
            "maps.app.goo.gl",
            "goo.gl",
            "google.co.in",
            "www.google.co.in"
        ];

        return (
            url.protocol === "https:" &&
            allowedHosts.includes(url.hostname)
        );
    } catch {
        return false;
    }
}

// Validate destination details
function validateDestination(body) {
    const {
        name,
        state,
        map_link,
        description
    } = body;

    if (
        typeof name !== "string" ||
        typeof state !== "string" ||
        typeof map_link !== "string" ||
        typeof description !== "string"
    ) {
        return false;
    }

    if (
        name.trim().length < 2 ||
        name.trim().length > 60 ||
        state.trim().length < 2 ||
        state.trim().length > 60 ||
        description.trim().length < 10 ||
        description.trim().length > 500 ||
        !validMapLink(map_link.trim())
    ) {
        return false;
    }

    for (let i = 1; i <= 3; i++) {
        const attractionName = body[`attraction${i}_name`];
        const attractionLink = body[`attraction${i}_link`];

        if (
            typeof attractionName !== "string" ||
            typeof attractionLink !== "string"
        ) {
            return false;
        }

        if (attractionName.trim() || attractionLink.trim()) {
            if (
                attractionName.trim().length < 2 ||
                attractionName.trim().length > 100 ||
                !validMapLink(attractionLink.trim())
            ) {
                return false;
            }
        }
    }

    return true;
}

// Serve admin login page
app.get("/south-india-control", (req, res) => {
    res.sendFile(path.join(__dirname, "..", "admin.html"));
});

// Protect dashboard
app.get("/dashboard.html", requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, "..", "dashboard.html"));
});

app.get("/admin.html", (req, res) => {
    res.sendStatus(404);
});

// Admin login
app.post("/api/admin/login", (req, res) => {
    const { username, password } = req.body;

    if (
        !process.env.ADMIN_USERNAME ||
        !process.env.ADMIN_PASSWORD ||
        username !== process.env.ADMIN_USERNAME ||
        password !== process.env.ADMIN_PASSWORD
    ) {
        return res.status(401).json({
            message: "Invalid username or password"
        });
    }

    req.session.regenerate((err) => {
        if (err) {
            return res.status(500).json({
                message: "Admin login failed"
            });
        }

        req.session.isAdmin = true;

        res.json({
            message: "Admin login successful"
        });
    });
});

// Admin logout
app.post("/api/admin/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({
                message: "Logout failed"
            });
        }

        res.json({
            message: "Logged out successfully"
        });
    });
});

// Admin status
app.get("/api/admin/status", (req, res) => {
    res.json({
        isAdmin: Boolean(req.session.isAdmin)
    });
});

// GET all destinations
app.get("/api/destinations", (req, res) => {
    const destinations = db.prepare(
        "SELECT * FROM destinations ORDER BY id"
    ).all();

    res.json(destinations);
});

// GET one destination
app.get("/api/destinations/:id", (req, res) => {
    const destination = db.prepare(
        "SELECT * FROM destinations WHERE id = ?"
    ).get(req.params.id);

    if (!destination) {
        return res.status(404).json({
            message: "Destination not found"
        });
    }

    res.json(destination);
});

// POST destination
app.post(
    "/api/destinations",
    requireAdmin,
    upload.single("image"),
    (req, res) => {
        if (!validateDestination(req.body)) {
            if (req.file) fs.unlinkSync(req.file.path);

            return res.status(400).json({
                message: "Please enter valid destination details."
            });
        }

        if (!req.file) {
            return res.status(400).json({
                message: "Please upload a destination image."
            });
        }

        const {
            name, state, map_link, description,
            attraction1_name, attraction1_link,
            attraction2_name, attraction2_link,
            attraction3_name, attraction3_link
        } = req.body;

        const image = "/uploads/" + req.file.filename;

        const result = db.prepare(`
            INSERT INTO destinations (
                name, state, image, map_link, description,
                attraction1_name, attraction1_link,
                attraction2_name, attraction2_link,
                attraction3_name, attraction3_link
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            name.trim(), state.trim(), image,
            map_link.trim(), description.trim(),
            attraction1_name.trim(), attraction1_link.trim(),
            attraction2_name.trim(), attraction2_link.trim(),
            attraction3_name.trim(), attraction3_link.trim()
        );

        const destination = db.prepare(
            "SELECT * FROM destinations WHERE id = ?"
        ).get(result.lastInsertRowid);

        res.status(201).json({
            message: "Destination added successfully",
            destination
        });
    }
);

// PUT destination
app.put(
    "/api/destinations/:id",
    requireAdmin,
    upload.single("image"),
    (req, res) => {
        const id = Number(req.params.id);

        const existing = db.prepare(
            "SELECT * FROM destinations WHERE id = ?"
        ).get(id);

        if (!existing) {
            if (req.file) fs.unlinkSync(req.file.path);

            return res.status(404).json({
                message: "Destination not found"
            });
        }

        if (!validateDestination(req.body)) {
            if (req.file) fs.unlinkSync(req.file.path);

            return res.status(400).json({
                message: "Please enter valid destination details."
            });
        }

        const {
            name, state, map_link, description,
            attraction1_name, attraction1_link,
            attraction2_name, attraction2_link,
            attraction3_name, attraction3_link
        } = req.body;

        const image = req.file
            ? "/uploads/" + req.file.filename
            : existing.image;

        db.prepare(`
            UPDATE destinations SET
                name = ?, state = ?, image = ?,
                map_link = ?, description = ?,
                attraction1_name = ?, attraction1_link = ?,
                attraction2_name = ?, attraction2_link = ?,
                attraction3_name = ?, attraction3_link = ?
            WHERE id = ?
        `).run(
            name.trim(), state.trim(), image,
            map_link.trim(), description.trim(),
            attraction1_name.trim(), attraction1_link.trim(),
            attraction2_name.trim(), attraction2_link.trim(),
            attraction3_name.trim(), attraction3_link.trim(),
            id
        );

        const destination = db.prepare(
            "SELECT * FROM destinations WHERE id = ?"
        ).get(id);

        res.json({
            message: "Destination updated successfully",
            destination
        });
    }
);

// DELETE destination
app.delete("/api/destinations/:id", requireAdmin, (req, res) => {
    const result = db.prepare(
        "DELETE FROM destinations WHERE id = ?"
    ).run(req.params.id);

    if (result.changes === 0) {
        return res.status(404).json({
            message: "Destination not found"
        });
    }

    res.json({
        message: "Destination deleted successfully"
    });
});

// Block access to backend files
app.use("/backend", (req, res) => {
    res.sendStatus(404);
});

// Serve uploaded images
app.use("/uploads", express.static(uploadFolder));

// Serve website files
app.use(express.static(
    path.join(__dirname, ".."),
    { dotfiles: "deny" }
));

// Error handling
app.use((err, req, res, next) => {
    console.error(err);

    if (err instanceof multer.MulterError) {
        return res.status(400).json({
            message: err.code === "LIMIT_FILE_SIZE"
                ? "Image must be 5 MB or smaller."
                : err.message
        });
    }

    res.status(500).json({
        message: "Something went wrong"
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
