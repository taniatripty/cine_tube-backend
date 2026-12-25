import express, { Application, Request, Response } from "express";
import cookieParser from "cookie-parser";
import { indexRoutes } from "../src/app/routes/index";
import { globalErrorHandler } from "./app/middleware/globalErrorHandler";
import { notFound } from "./app/middleware/notFound";
import cors from "cors";
import { envVars } from "./app/config/env";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./app/lib/auth";
import path from "node:path";
import { PaymentController } from "./app/module/payment/payment.controller";


const app: Application = express();
app.use(cookieParser());

app.set("view engine", "ejs");

app.set(
  "views",
  path.resolve(process.cwd(), "src/app/templates"),
);

app.post(
  "/webhook",
  express.raw({ type: "application/json" }),PaymentController.handleStripeWebhookEvent);



app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// app.use(
//   cors({
//     origin: [
//       envVars.FRONTEND_URL,
//       envVars.BETTER_AUTH_URL,
//       "http://localhost:3000",
//       "http://localhost:5000",
//     ],

//     credentials: true,

//     methods: [
//       "GET",
//       "POST",
//       "PUT",
//       "DELETE",
//       "PATCH",
//     ],

//     allowedHeaders: [
//       "Content-Type",
//       "Authorization",
//     ],
//   }),
// );

const allowedOrigins = [
  process.env.APP_URL || "http://localhost:3000",
  process.env.PROD_APP_URL, // Production frontend URL
].filter(Boolean); // Remove undefined values

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, Postman, etc.)
      if (!origin) return callback(null, true);

      // Check if origin is in allowedOrigins or matches Vercel preview pattern
      const isAllowed =
        allowedOrigins.includes(origin) ||
        /^https:\/\/next-blog-client.*\.vercel\.app$/.test(origin) ||
        /^https:\/\/.*\.vercel\.app$/.test(origin); // Any Vercel deployment

      if (isAllowed) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cookie"],
    exposedHeaders: ["Set-Cookie"],
  }),
);

app.use("/api/v1", indexRoutes);


app.use(
  "/api/auth",
  toNodeHandler(auth),
);




app.get("/", (req: Request, res: Response) => {
  res.send("welcome to cine-tube-backend API");
});

app.use(notFound);
app.use(globalErrorHandler);

export default app;