const crypto = require("crypto");
const util = require("util");
const scrypt = util.promisify(crypto.scrypt);
const { userSchema } = require("../validation/userSchema");
const prisma = require("../db/prisma");
const { randomUUID } = require("crypto");
const jwt = require("jsonwebtoken"); 
const { StatusCodes } = require("http-status-codes")
const { OAuth2Client } = require("google-auth-library");
const placeHolderPassword = "PLACEHOLDER_PASSWORD"; // Placeholder for Google users

const cookieFlags = (req) => {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production", // only when HTTPS is available
    sameSite: "Strict",
  };
};

const setJwtCookie = (req, res, user) => {
  // Sign JWT
  const payload = { id: user.id, csrfToken: randomUUID() };
  const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h" }); // 1 hour expiration
  // Set cookie.  Note that the cookie flags have to be different in production and in test.
  res.cookie("jwt", token, { ...cookieFlags(req), maxAge: 3600000 }); // 1 hour expiration
  return payload.csrfToken; // this is needed in the body returned by logon() or register()
};

async function register(req, res, next) {
    let isPerson = false;
    if (req.body.recaptchaToken) {
        const token = req.body.recaptchaToken;
        const params = new URLSearchParams();
        params.append("secret", process.env.RECAPTCHA_SECRET);
        params.append("response", token);
        params.append("remoteip", req.ip);
        const response = await fetch(
        // might throw an error that would cause a 500 from the error handler
        "https://www.google.com/recaptcha/api/siteverify",
        {
            method: "POST",
            body: params.toString(),
            headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            },
        },
        );
        const data = await response.json();
        if (data.success) isPerson = true;
        delete req.body.recaptchaToken;
    } else if (
        process.env.RECAPTCHA_BYPASS &&
        req.get("X-Recaptcha-Test") === process.env.RECAPTCHA_BYPASS
    ) {
        // might be a test environment
        isPerson = true;
    }
    if (!isPerson) {
        return res
        .status(StatusCodes.BAD_REQUEST)
        .json({ message: "Bot verification failed. Please complete the reCAPTCHA." });
    }
    
    const { error, value } = userSchema.validate(req.body, { abortEarly: false });

    if (error) {
        return res.status(400).json({
            message: "Validation failed",
            details: error.details,
        });
    } 

    value.hashedPassword = await hashPassword(value.password);
    delete value.password;

    try {
        const result = await prisma.$transaction( async (tx) => {
            const newUser = await tx.user.create({
                data: {name: value.name, email: value.email, hashedPassword: value.hashedPassword },
                select: { id: true, email: true, name: true}
            });

            const welcomeTaskData = [
                {title: "Complete your profile", userId: newUser.id, priority: "medium"},
                {title: "Add your first task", userId: newUser.id, priority: "high"},
                {title: "Explore the app", userId: newUser.id, priority: "low"}
            ];

            await tx.task.createMany({ data: welcomeTaskData });

            const welcomeTasks = await tx.task.findMany({
                where: {userId: newUser.id,
                    title: { in: welcomeTaskData.map(task => task.title) }
                },
                select: {
                    id: true,
                    title: true,
                    isCompleted: true,
                    userId: true,
                    priority: true,
                }
            });

            return {user: newUser, welcomeTasks};
        });
        
        let csrfToken  = setJwtCookie(req, res, result.user)

        res.status(201).json({
            user: result.user,
            csrfToken 
        });
        return;

    } catch (err) {
        if (err.code === "P2002") {
            return res.status(400).json({
                message: "Email already registered"
            });
        } else {
            return next(err);
        }
    }
}

async function googleLogon(req, res) {
    const client = new OAuth2Client(
        process.env.GOOGLE_CLIENT_ID, 
        process.env.GOOGLE_CLIENT_SECRET,
        process.env.GOOGLE_REDIRECT_URL
    );

    const { code } = req.body;

    if (!code) {
        return res.status(400).json({ message: "Authorization code is required" });
    }

    let ticket;
    try {
        const { tokens } = await client.getToken({code, redirect_uri: process.env.GOOGLE_REDIRECT_URL});
        client.setCredentials(tokens);
        ticket = await client.verifyIdToken({
            idToken: tokens.id_token,
            audience: process.env.GOOGLE_CLIENT_ID,
        });

    } catch (err) {
        console.error("Google authentication error:", err);
        return res.status(401).json({ message: "Google authentication failed" });
    }

    try {
        const payload = ticket.getPayload();

        const email = String(payload.email).toLowerCase()
        const name = String(payload.name).trim() || email;

        let user = await prisma.user.findUnique({
            where: { email },
        });

        let newUser = false;

        if (!user) {
            // Create a new user if not found
            newUser = true;
            user = await prisma.user.create({
                data: { name, email, hashedPassword: await hashPassword(placeHolderPassword) }, // Using placeholder password for Google users
                select: { id: true, email: true, name: true }
            });
        }

        const csrfToken = setJwtCookie(req, res, user);

        if (newUser){ 
            return res.status(201).json({
                user: {
                    name: user.name,
                    email: user.email
                },
                csrfToken 
            });
        }

        res.status(200).json({
            name: user.name,
            email: user.email,
            csrfToken 
        });
    } catch (err) {
        console.error("Error during Google logon:", err);
        return res.status(500).json({ message: "Internal server error" });
    }
}

// async function googleLogon(req, res) {
//   if (!req.body || !req.body.code) {
//     return res
//       .status(StatusCodes.BAD_REQUEST)
//       .json({ message: "Authorization code is required." });
//   }

//   try {
//     const googleClient = new OAuth2Client({
//       clientId: process.env.GOOGLE_CLIENT_ID,
//       clientSecret: process.env.GOOGLE_CLIENT_SECRET,
//       redirectUri: process.env.GOOGLE_REDIRECT_URI,
//     });

//     const { tokens } = await googleClient.getToken(req.body.code);
//     googleClient.setCredentials(tokens);

//     // verify Google token
//     const ticket = await googleClient.verifyIdToken({
//       idToken: tokens.id_token,
//       audience: process.env.GOOGLE_CLIENT_ID,
//     });

//     const payload = ticket.getPayload();
//     if (!payload.email.trim()) {
//       return res
//         .status(401)
//         .json({ message: "Google user info is not verified" });
//     }

//     const googleUserEmail = String(payload.email).toLowerCase();
//     const googleUserName = payload.name.trim() || googleUserEmail;
//     // look up by email
//     // if not, create new user with a random password
//     const existingUser = await prisma.user.findUnique({
//       where: { email: googleUserEmail },
//     });

//     // create a new user
//     if (!existingUser) {
//       const hashedPassword = await hashPassword(
//         "Fake_Pa$$word_for_gOOgle_l0g0n",
//       );

//       const newUser = await createUserWithTasks({
//         email: googleUserEmail,
//         name: googleUserName,
//         hashedPassword: hashedPassword,
//       });

//       const csrfToken = setJwtCookie(req, res, newUser.user);

//       return res.status(201).json({
//         user: newUser.user,
//         welcomeTasks: newUser.welcomeTasks,
//         csrfToken: csrfToken,
//       });
//     }

//     // login existing user
//     const csrfToken = setJwtCookie(req, res, existingUser);

//     return res.status(StatusCodes.OK).json({
//       name: existingUser.name,
//       email: existingUser.email,
//       roles: existingUser.roles,
//       csrfToken: csrfToken,
//     });
//   } catch (err) {
//     return res
//       .status(StatusCodes.UNAUTHORIZED)
//       .json({ message: "Invalid Google token" });
//   }
// }

async function logon(req, res) {
    const email = req.body.email.toLowerCase();
    const password = req.body.password;
    const user = await prisma.user.findUnique({
        where: { email },
    });

    if (!user) {
        return res.status(401).json({
            message: "User not found"
        });
    }

    const goodCredentials = user && await comparePassword(password, user.hashedPassword);

    if (!goodCredentials) {
        return res.status(401).json({
            message: "Credentials don't match"
        });
    }

    let csrfToken = setJwtCookie(req, res, user)

    res.status(200).json({
        name: user?.name,
        email: user?.email,
        csrfToken 
    });
}

async function show(req, res) {
    const userId = parseInt(req.params.id);

    if (isNaN(userId)) {
        return res.status(400).json({ error: "Invalid user ID"});
    }

    if (userId !== req.user.id) {
        return res.status(403).json({ error: "Forbidden" });
    }

    const user = await prisma.user.findUnique({
        where: {id: userId },
        select: {
            id: true,
            name: true, 
            email: true,
            createdAt: true,
            Task: {
                where: {isCompleted: false},
                select: {
                    id: true,
                    title: true, 
                    priority: true,
                    createdAt: true
                },
                orderBy: {createdAt: "desc" },
                take: 5
            }
        }
    });

    if (!user) {
        return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json(user);
}

function logoff(req, res) {
    res.clearCookie("jwt", cookieFlags(req));
    
    res.status(200).json({
        message: "Logged out"
    });
}


async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function comparePassword(inputPassword, storedHash) {
  const [salt, key] = storedHash.split(":");
  const keyBuffer = Buffer.from(key, "hex");
  const derivedKey = await scrypt(inputPassword, salt, 64);
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

async function createUserWithTasks({ email, name, hashedPassword }) {
  return await prisma.$transaction(async (tx) => {
    const newUser = await tx.user.create({
      data: { name, email, hashedPassword },
      select: { id: true, email: true, name: true },
    });

    const welcomeTaskData = [
      { title: "Complete your profile", userId: newUser.id, priority: "medium" },
      { title: "Add your first task", userId: newUser.id, priority: "high" },
      { title: "Explore the app", userId: newUser.id, priority: "low" },
    ];

    await tx.task.createMany({ data: welcomeTaskData });

    const welcomeTasks = await tx.task.findMany({
      where: {
        userId: newUser.id,
        title: { in: welcomeTaskData.map((task) => task.title) },
      },
      select: {
        id: true,
        title: true,
        isCompleted: true,
        userId: true,
        priority: true,
      },
    });

    return { user: newUser, welcomeTasks };
  });
}

module.exports = { register, logon, logoff, show, googleLogon }