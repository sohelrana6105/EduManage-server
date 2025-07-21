const express = require("express");
const cors = require("cors");
require("dotenv").config();
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
// jwt step : 1 in sever
const jwt = require("jsonwebtoken");
// Stripe js : 1
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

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
    const assignmentsCollection = db.collection("assignments");
    const EnrollmentCollecton = db.collection("enrollments");
    const assignmentSubmissionCollecton = db.collection("assignmentSubmission");
    const feedbackCollection = db.collection("feedbacks");
    const teacherApplicationsCollection = db.collection("teacherApplications");

    /**-----------------------------
 Verify admin route here  beacuse after collection is use
 if you dont do this it will show refererece error usecollection is no defined
 --------------------------------*/

    const verifyAdmin = async (req, res, next) => {
      const email = req.decoded.email;
      // console.log(email);
      const user = await usersCollection.findOne({ email });
      // console.log(user.role);

      if (user?.role !== "admin") {
        return res.status(403).send({
          message: "forbidden -you are not admin . Only admin can acces here",
        });
      }

      next();
    };

    /* __________________________________________________________________
                    ****👤User all route *****
    __________________________________________________________________ */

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
    // GET /users/:email
    app.get("/users/:email", verifyToken, async (req, res) => {
      const email = req.params.email;
      const tokenEmail = req.decoded.email;

      if (tokenEmail !== email) {
        return res.status(401).send({ message: "Unauthorized acces" });
      }

      const user = await usersCollection.findOne({ email });
      res.send(user);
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
    // Get all class which is aproved only
    app.get("/allclass/approved", verifyToken, async (req, res) => {
      const useremail = req.query.email;
      const tokenEmail = req.decoded.email;
      console.log(useremail);

      if (tokenEmail !== useremail) {
        return res
          .status(403)
          .send({ message: "access denided User email must needed" });
      }

      const approvedClasses = await classCollection
        .find({ status: "approved" })
        .toArray();
      res.send(approvedClasses);
    });

    // Get single class ID based
    app.get("/class/:id", async (req, res) => {
      const classId = req.params.id;
      console.log(classId);

      if (!ObjectId.isValid(classId)) {
        return res.status(400).send({ message: "Invalid ID" });
      }

      const query = { _id: new ObjectId(classId) };

      const singleclass = await classCollection.findOne(query);
      res.send(singleclass);
    });

    // get class id data with id
    app.get("/my-class/:id", verifyToken, async (req, res) => {
      const id = req.params.id;
      const decodedEmail = req.decoded.email;

      const cls = await classCollection.findOne({ _id: new ObjectId(id) });

      if (!cls) {
        return res.status(404).send({ error: "Class not found" });
      }

      if (cls.instructorEmail !== decodedEmail) {
        return res
          .status(403)
          .send({ error: "Forbidden: You can't access this class" });
      }

      res.send(cls);
    });

    //  GET: Get all classes for a specific teacher
    app.get("/my-classes", verifyToken, async (req, res) => {
      try {
        const email = req.query.email;

        if (!email) {
          return res.status(400).send({ message: "Email query is required" });
        }

        // Optional: verify that the email in token matches query
        const tokenEmail = req.decoded?.email;
        if (email !== tokenEmail) {
          return res.status(403).send({ message: "Forbidden: email mismatch" });
        }

        const classes = await classCollection
          .find({ instructorEmail: email })
          .toArray();

        res.send(classes);
      } catch (error) {
        console.error("Error getting teacher classes:", error);
        res.status(500).send({ message: "Failed to load classes" });
      }
    });

    // POST: Add a new class
    // Protected routes
    app.post("/add-class", verifyToken, async (req, res) => {
      const tokenUserEmail = req.decoded.email;
      console.log("tokenemail", tokenUserEmail);

      try {
        const newClass = req.body;
        // console.log(newClass);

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

    // Get all assignments for a specific classId
    app.get("/class/assignments/:id", verifyToken, async (req, res) => {
      const classId = req.params.id;
      const useremail = req.query.email;
      const tokenEmail = req.decoded.email;

      // console.log(classId, tokenEmail, useremail);
      //  No email? Reject
      if (useremail !== tokenEmail) {
        return res
          .status(401)
          .send({ message: "Unauthorized: Email is required" });
      }

      try {
        const assignments = await assignmentsCollection
          .find({ classId })
          .toArray();

        res.send(assignments);
      } catch (err) {
        res.status(500).send({ message: "Server Error", error: err.message });
      }
    });

    app.post("/assignments", verifyToken, async (req, res) => {
      const assignment = req.body;
      const tokenUserEmail = req.decoded.email;
      const useremail = assignment.assignmentCreator;

      // console.log("assignment", assignment);
      // console.log("tokenemail", tokenUserEmail),
      //   console.log("useremail", useremail);
      if (tokenUserEmail !== useremail) {
        return res.status(401).send({ message: "Unauthorized acees " });
      }

      try {
        const result = await assignmentsCollection.insertOne(assignment);
        res.status(201).send({ message: "Assignment created", result: result });
      } catch (error) {
        console.error("Error creating assignment:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    //total submission
    app.get("/submissions/count/:id", async (req, res) => {
      try {
        const classId = req.params.id;
        // console.log(classId);
        const submissionCount =
          await assignmentSubmissionCollecton.countDocuments({
            classId,
          });
        // console.log(submissionCount);
        res.send(submissionCount);
      } catch (error) {
        console.error("Error fetching submission count:", error);
        res.status(500).send({ error: "Failed to fetch submission count" });
      }
    });

    // class assignmet submission data lish
    app.post("/submissions", async (req, res) => {
      const submission = req.body;
      const { assignmentId, studentEmail } = submission;
      // console.log(submission);

      try {
        // Optional: Check for duplicate submission
        const existing = await assignmentSubmissionCollecton.findOne({
          assignmentId,
          studentEmail,
        });

        if (existing) {
          return res.status(400).send({
            message: "You already submitted this assignment.",
            exist: "exist",
          });
        }

        // Save the submission
        const insertResult = await assignmentSubmissionCollecton.insertOne(
          submission
        );

        // Increment the submission count in assignments collection
        const updateResult = await assignmentsCollection.updateOne(
          { _id: new ObjectId(assignmentId) },
          { $inc: { submissionCount: 1 } }
        );

        res.send({
          message: "Submitted and counter updated",
          updateResult,
          insertResult,
        });
      } catch (err) {
        console.error("Submission Error:", err);
        res.status(500).send({ error: "Failed to submit assignment" });
      }
    });

    // teacher update class API
    app.put("/update-class/:id", async (req, res) => {
      const classId = req.params.id;
      const updatedData = req.body;

      const updateClass = {
        title: updatedData.title,
        price: updatedData.price,
        image: updatedData.image,
        description: updatedData.description,
        updatedAt: new Date().toISOString(),
      };
      // console.log("classId", classId);
      // console.log(updateClass);

      try {
        const result = await classCollection.updateOne(
          { _id: new ObjectId(classId) },
          {
            $set: updateClass,
          }
        );

        res.send(result);
      } catch (error) {
        console.error("Error updating class:", error);
        res.status(500).send({ error: "Failed to update class" });
      }
    });

    // teacher delete api route
    app.delete("/my-class/:id", verifyToken, async (req, res) => {
      const classId = req.params.id;
      const tokenEmail = req.decoded.email;
      const { teacherEmail } = req.body;

      // console.log("classID", classId);
      // console.log("tokenemail", tokenEmail);
      // console.log("req body", req.body);

      // Match email in token vs client request
      if (tokenEmail !== teacherEmail) {
        return res
          .status(403)
          .send({ message: "Unauthorized request. Email mismatch." });
      }

      // console.log("verified");

      const result = await classCollection.deleteOne({
        _id: new ObjectId(classId),
      });

      // const result = true;

      if (result) {
        res.send({ message: "Class deleted successfully", result });
      } else {
        res.status(400).send({ message: "Failed to delete class" });
      }
    });

    // teache on Edumanage --------
    // --------------------

    // GET: Get a user's request status
    app.get(
      "/teacher-requests/status/:email",
      verifyToken,
      async (req, res) => {
        try {
          const email = req.params.email;

          const tokenEmail = req.decoded.email;
          if (email !== tokenEmail) {
            return res
              .status(403)
              .send({ message: "Forbidden acces .You cant request" });
          }

          const result = await teacherApplicationsCollection.findOne({ email });
          res.send(result);
        } catch (error) {
          res.status(500).send({ message: error.message });
        }
      }
    );

    // POST: Submit teacher request
    app.post("/teacher-requests", verifyToken, async (req, res) => {
      try {
        const data = req.body;
        const { email } = data;
        const tokenEmail = req.decoded.email;
        if (email !== tokenEmail) {
          return res
            .status(403)
            .send({ message: "Forbidden acces .You cant request" });
        }
        // console.log(data);

        // Check if there's already a pending or approved request for the user
        const existingRequest = await teacherApplicationsCollection.findOne({
          email: email,
          status: "pending", // Block unless rejected
        });

        if (existingRequest) {
          return res.status(400).send({
            message: "You have already submitted a request which is pending ",
          });
        }

        const result = await teacherApplicationsCollection.insertOne(data);
        res.send(result);
      } catch (error) {
        res.status(500).send({
          message: "Failed to submit teacher request.",
          error: error.message,
        });
      }
    });

    // PATCH: Re-request
    app.patch(
      "/teacher-requests/retry/:email",
      verifyToken,
      async (req, res) => {
        const updateData = req.body; // { experience, title, category }
        const email = req.params.email;
        const tokenEmail = req.decoded.email;

        if (tokenEmail !== email) {
          res.status(403).send({ error: "Forbidden acces" });
        }

        try {
          console.log("email", email);
          console.log(updateData);

          const updateFields = {
            status: "pending",
            updateAt: new Date(),
            ...updateData,
          };

          const result = await teacherApplicationsCollection.updateOne(
            { email, status: "rejected" },
            { $set: updateFields }
          );

          res.send(result);
        } catch (error) {
          console.error(error);
          res.status(500).send({ error: "Failed to update request" });
        }
      }
    );

    /**-------------------------------
         Admin  Related  api
-------------------------------- */

    // Get all class which are added by the teach
    app.get("/allclass", verifyToken, verifyAdmin, async (req, res) => {
      try {
        const page = parseInt(req.query.page);
        const limit = parseInt(req.query.limit);
        const skip = (page - 1) * limit;

        console.log("page", page, "limit", limit, "skip", skip);

        const classesResult = await classCollection
          .find()
          .skip(skip)
          .limit(limit)
          .toArray();
        res.send(classesResult);
      } catch (error) {}
    });

    // ------Total class count  (for all class) -------
    app.get("/class-count", verifyToken, verifyAdmin, async (req, res) => {
      try {
        const count = await classCollection.estimatedDocumentCount();
        res.send({ count });
      } catch (error) {
        res.status(500).send({ message: "Failed to get class count" });
      }
    });

    // get all the request of teacher
    app.get("/teacher-requests", verifyToken, verifyAdmin, async (req, res) => {
      const requests = await teacherApplicationsCollection.find().toArray();
      res.send(requests);
    });
    // update the teacher request statues when admin will approved
    app.patch(
      "/teacher-requests/approve/:email",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        const email = req.params.email;
        console.log(email);

        const updateRequest = await teacherApplicationsCollection.updateOne(
          { email },
          { $set: { status: "approved", updateAt: new Date().toISOString() } }
        );

        const updateUser = await usersCollection.updateOne(
          { email },
          { $set: { role: "teacher", updateAt: new Date().toISOString() } }
        );

        res.send({ requestUpdate: updateRequest, userUpdate: updateUser });
      }
    );
    // update the teacher request when admin will reject
    app.patch(
      "/teacher-requests/reject/:email",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        const email = req.params.email;
        console.log(email);

        const result = await teacherApplicationsCollection.updateOne(
          { email },
          { $set: { status: "rejected", updateAt: new Date().toISOString() } }
        );

        const updateUser = await usersCollection.updateOne(
          { email },
          { $set: { role: "student", updateAt: new Date().toISOString() } }
        );

        res.send({ result, updateUser });
      }
    );

    //  Get the user by email only Admin can do this
    app.get("/users", verifyToken, verifyAdmin, async (req, res) => {
      try {
        const search = req.query.search || "";
        const page = parseInt(req.query.page);
        const limit = parseInt(req.query.limit);
        const skip = (page - 1) * limit;
        console.log("page", page, "limit", limit);

        // console.log(search);
        // Regex conditoion for email field
        const nameCondition = {
          name: { $regex: search, $options: "i" },
        };

        // Regex conditoion for name field
        const emailCondition = {
          email: { $regex: search, $options: "i" },
        };

        // Final query (OR conditon)
        const query = {
          $or: [nameCondition, emailCondition],
        };

        // const query = {
        //   $or: [
        //     { name: { $regex: search, $options: "i" } },
        //     { email: { $regex: search, $options: "i" } },
        //   ],
        // };

        const users = await usersCollection
          .find(query)
          .skip(skip)
          .limit(limit)
          .toArray();
        res.send(users);
      } catch (error) {
        console.error("Error fetching paginated users:", error);
        res.status(500).send({ message: "Server Error" });
      }
    });

    //--------total users pagination count---------------
    app.get("/user-count", verifyToken, verifyAdmin, async (req, res) => {
      try {
        const count = await usersCollection.estimatedDocumentCount();
        res.send({ count });
      } catch (error) {
        res.status(500).send({ message: "Failed to get user count" });
      }
    });

    // uudate the user role when admin will click the {make admin} button

    app.patch(
      "/users/admin/:email",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        try {
          const email = req.params.email;
          const id = req.body.userID;

          console.log("email:", email, "id:", id);

          const result = await usersCollection.updateOne(
            { _id: new ObjectId(id), email: email },
            { $set: { role: "admin" } }
          );

          res.send(result);
        } catch (error) {
          console.error("Error making admin:", error);
          res
            .status(500)
            .send({ message: "Internal Server Error", error: error.message });
        }
      }
    );

    // when admin wll accept or approved the the class then status will change
    app.patch(
      "/classes/approve/:id",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        try {
          const id = req.params.id;
          console.log(id);
          const result = await classCollection.updateOne(
            { _id: new ObjectId(id) },
            { $set: { status: "approved" } }
          );

          res.send(result);
        } catch (error) {
          console.error("Error approving class:", error.message);
          res.status(500).send({ error: "Internal server error" });
        }
      }
    );
    // when admin wll reject  the the class then status will change
    app.patch(
      "/classes/reject/:id",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        try {
          const id = req.params.id;
          console.log(id);

          const result = await classCollection.updateOne(
            { _id: new ObjectId(id) },
            { $set: { status: "rejected" } }
          );

          res.send(result);
        } catch (error) {
          console.error("Error rejecting class:", error.message);
          res.status(500).send({ error: "Internal server error" });
        }
      }
    );

    /**------------------------
          Home related api
    --------------------------*/
    // Get all popular class soritng by enrolled
    app.get("/popular-classes", async (req, res) => {
      try {
        const popularClasses = await classCollection
          .find({ status: "approved" }) // Only show approved classes
          .sort({ enrolled: -1 }) // Sort by enrolled count, descending
          .limit(6)
          .toArray();

        res.send(popularClasses);
      } catch (error) {
        console.error("Error fetching popular classes:", error.message);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    // Get all feedback
    // Get all feedbacks
    app.get("/feedbacks", async (req, res) => {
      try {
        const result = await feedbackCollection.find().toArray();
        res.status(200).send(result);
      } catch (error) {
        console.error("Error fetching feedbacks:", error);
        res.status(500).send({ message: "Failed to fetch feedbacks." });
      }
    });

    //  Total users,total enrollment,total classes
    app.get("/edumanage-summary", async (req, res) => {
      // console.log("API hit: /edumanage-summary");
      try {
        const totalUsers = await usersCollection.estimatedDocumentCount();

        const totalClasses = await classCollection.estimatedDocumentCount();

        const totalEnrollments =
          await EnrollmentCollecton.estimatedDocumentCount();

        res.send({
          totalUsers,
          totalClasses,
          totalEnrollments,
        });
        // console.log("the output", totalUsers, totalClasses.totalEnrollments);
      } catch (error) {
        console.error("Error fetching admin stats:", error);
        res.status(500).send({ message: "Server error" });
      }
    });

    /**-------------------------------
         Paymeent Related  api
        -------------------------------- */

    // GET /enrolled/check?classId=xxx&email=xxx
    app.get("/enrolled/check", async (req, res) => {
      const { classId, email } = req.query;
      console.log(classId, email);

      const enrolled = await EnrollmentCollecton.findOne({ classId, email });
      res.send({ enrolled: !!enrolled });
    });

    // enrolled classes
    app.get("/enrolled-classes/:email", async (req, res) => {
      const email = req.params.email;
      const enrolled = await EnrollmentCollecton.find({ email }).toArray();
      res.send(enrolled);
    });

    // enroll info
    app.post("/enroll", async (req, res) => {
      const paymentData = req.body;
      const { classId } = paymentData;

      console.log("payment data", paymentData);

      try {
        const result = await EnrollmentCollecton.insertOne(paymentData);

        // Also update class enrolled count if needed
        await classCollection.updateOne(
          { _id: new ObjectId(classId) },
          { $inc: { enrolled: 1 } }
        );

        res.send({ success: true, insertedId: result.insertedId });
      } catch (error) {
        res.status(500).send({ error: "Enrollment failed" });
      }
    });

    // Backend: Create Payment Intent
    app.post("/create-payment-intent", async (req, res) => {
      const { amount: amountInCents } = req.body;
      console.log(amountInCents);

      if (!amountInCents || typeof amountInCents !== "number") {
        return res.status(400).send({ error: "Invalid amount" });
      }

      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: Math.round(amountInCents), // ensure it's an integer
          currency: "usd",
          payment_method_types: ["card"],
        });

        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (err) {
        console.error("Stripe Payment Intent Error:", err.message);
        res.status(500).send({ error: "Failed to create payment intent" });
      }
    });

    /**----------------------------
 * --------------------------
 ---------------------------*/
    // feedbacks POST route
    app.post("/feedback", async (req, res) => {
      try {
        const feedback = req.body;
        console.log(feedback);

        const result = await feedbackCollection.insertOne(feedback);

        res.status(201).send(result);
      } catch (error) {
        console.error("Error submitting feedback:", error);
        res.status(500).send({ message: "Failed to submit feedback" });
      }
    });

    // -----------------------------------------------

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
