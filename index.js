const express = require("express");
const cors = require("cors");
require("dotenv").config();
const { MongoClient, ServerApiVersion } = require("mongodb");
// jwt step : 1 in sever
const jwt = require("jsonwebtoken");

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

/**___________ jwt step 2 ________*/
// ✅ JWT token generate route

// console.log(process.env.JWT_SECRET);
app.post("/jwt", async (req, res) => {
  const user = req.body; // example: { email: "test@gmail.com" }
  // console.log(user);
  if (!user?.email) {
    return res
      .status(400)
      .send({ error: "Email is required to generate token" });
  }
  const token = jwt.sign(user, process.env.JWT_SECRET, {
    expiresIn: "7d", // you can also use "1h", "30m" etc
  });

  res.send({ token });
});

/**___________ jwt step 3 ________ */
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  // console.log("authheader", authHeader);

  if (!authHeader)
    return res.status(401).send({ error: "Unauthorized acess " });

  const token = authHeader.split(" ")[1];

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).send({ error: "Forbidden" });
    }
    req.decoded = decoded;
    next();
  });
};

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.2rg7znb.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
  autoSelectFamily: false,
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();

    /* 🌐__________________________________________________________
                     All collection of Database
    _________________________________________________________________ */
    const db = client.db("EduManage"); // your database name
    const usersCollection = db.collection("Users");
    const classCollection = db.collection("classes");

    /*  ================================================================
                    ****👤User all route *****
    ==================================================================== */

    //  Get user role in and send to the client side

    app.get("/users/role/:email", async (req, res) => {
      const email = req.params.email;

      // console.log(email);

      const user = await usersCollection.findOne({ email });

      if (!user) {
        return res.status(404).send({ message: "User not found" });
      }

      res.send({ role: user.role });
    });

    //  Post user in the database  after register

    app.post("/users", async (req, res) => {
      const user = req.body;
      // console.log(" Received user:", user);

      //  Optional: check if user already exists
      const existing = await usersCollection.findOne({ email: user.email });
      if (existing) {
        const updateResult = await usersCollection.updateOne(
          { email: user.email },
          { $set: { lastLogin: new Date().toISOString() } }
        );

        return res
          .status(200)
          .send({ message: "User already exists", result: updateResult });
      }

      const result = await usersCollection.insertOne(user);
      res.status(201).send({
        message: " User saved successfully",
        result: result,
      });
    });

    /*  ================================================================
                    ****Teacher related route *****
    ==================================================================== */

    // POST: Add a new class
    // Protected routes
    app.post("/add-class", verifyToken, async (req, res) => {
      const tokenUserEmail = req.decoded.email;
      console.log("tokenemail", tokenUserEmail);

      try {
        const newClass = req.body;
        console.log(newClass);

        const { instructorEmail } = newClass;
        console.log(instructorEmail);

        if (tokenUserEmail !== instructorEmail) {
          return res.status(403).send({
            message: "You are not authorized to access this information.",
          });
        }

        const result = await classCollection.insertOne(newClass);
        res
          .status(201)
          .send({ message: "Class added succesfully", data: result });
      } catch (error) {
        console.error("Error adding class:", error);
        res
          .status(500)
          .send({ success: false, message: "Failed to add class" });
      }
    });

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
  } finally {
    // Ensures that the client will close when you finish/error
  }
}
run().catch(console.dir);

// Test route
app.get("/", (req, res) => {
  res.send("Welcome to EduManage Server!");
});

// Start server only after DB connection is ready
app.listen(PORT, () => {
  console.log(`Server running on  http://localhost:${PORT}`);
});
