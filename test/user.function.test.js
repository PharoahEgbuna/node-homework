require("dotenv").config();
const request = require("supertest");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const prisma = require("../db/prisma");
let agent;
let saveRes;
const { app, server } = require("../app");

beforeAll(async () => {
  // clear database
  await prisma.task.deleteMany(); // delete all tasks
  await prisma.user.deleteMany(); // delete all users
  agent = request.agent(app);
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

describe("register a user ", () => {
  let saveRes = null; // we'll declare this out here, so that we can reference it in several tests
  it("46. it creates the user entry", async () => {
    const newUser = {
      name: "John Deere",
      email: "jdeere@example.com",
      password: "Pa$$word20",
    };
    saveRes = await agent.post("/api/users/register").send(newUser);
    expect(saveRes.status).toBe(201);
  });

  it("47. registration returns an object with the expected name property", () => {
    expect(saveRes.body.user).toHaveProperty("name", "John Deere");
  });

  it("48. registration returns an object with a csrfToken property", () => {
    expect(saveRes.body).toHaveProperty("csrfToken");
  });

  it("49. You can logon as the newly registered user", async () => {
    const logUser = {
        email: "jdeere@example.com",
        password: "Pa$$word20",
    }
    saveRes = await agent.post("/api/users/logon").send(logUser);
    expect(saveRes.status).toBe(200);
  });

  it("50. Verify login status", async () => {
    const statusRes = await agent.get("/api/tasks").set("Accept", "application/json");
    expect(statusRes.status).toBe(200);
  });

  it("51. Logout the user", async () => {
    const token = saveRes.body.csrfToken; // Assuming the token is returned in the response body

    const logoutRes = await agent
        .post("/api/users/logoff")
        .set("X-CSRF-TOKEN", token)

    expect(logoutRes.status).toBe(200);
  });
  
  it("52. Verify login status after logout", async () => {
    const statusRes = await agent.get("/api/tasks").set("Accept", "application/json");
    expect(statusRes.status).toBe(401);
  });
});
