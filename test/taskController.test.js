require("dotenv").config();
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL; // point to the test database!
const prisma = require("../db/prisma");
const httpMocks = require("node-mocks-http");
const EventEmitter = require("events").EventEmitter;
const {
  index,
  show,
  create,
  update,
  deleteTask,
} = require("../controllers/taskController");
const register = require("../controllers/userController").register;
const waitForRouteHandlerCompletion = require("./waitForRouteHandlerCompletion");

// a few useful globals
let user1 = null;
let user2 = null;
let saveRes = null;
let saveData = null;
let saveTaskId = null;

beforeAll(async () => {
  // clear database
  await prisma.task.deleteMany(); // delete all tasks
  await prisma.user.deleteMany(); // delete all users
  user1 = await prisma.user.create({data: { name: "Bob",
    email: "bob@sample.com", hashedPassword: "nonsense"}});
  user2 = await prisma.user.create({data: { name: "Alice",
    email: "alice@sample.com", hashedPassword: "nonsense"}});
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("testing task creation", () => {
    it("14. cant create a task without a user id", async () => {
        const req = httpMocks.createRequest({
            method: "POST",
            body: { title: "first task" },
        });
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        expect.assertions(1);
        try {
            await waitForRouteHandlerCompletion(create, req, saveRes);
        } catch (e) {
            expect(e.name).toBe("TypeError");
        }
    });

    it("15. cannot create a task with a non-existent user id", async () => {
        const req = httpMocks.createRequest({
            method: "POST",
            body: { title: "first task" },
            user: { id: 9999 } // non-existent user id
        });
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        expect.assertions(1);
        try {
            await waitForRouteHandlerCompletion(create, req, saveRes);
        } catch (e) {
            console.log("Caught error:", e);
            expect(e.name).toBe("PrismaClientKnownRequestError");
        }
    });

    it("16. with a valid user id, create() succeeds with 201 status code", async () => {
        const req = httpMocks.createRequest({
            method: "POST",
            body: { title: "first task"},
            user: { id: user1.id } // valid user id
        });
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(create, req, saveRes);
        expect(saveRes.statusCode).toBe(201);
    });

    it("17. object returned from valid create() call has the expected title", async () => {
        saveData = saveRes._getJSONData();
        expect(saveData.title).toBe("first task");
    });

    it("18. object returned from valid create() call has the expected isCompleted value", async () => {
        expect(saveData.isCompleted).toBe(false);
    });

    it("19. the success object does not have a value for userId", async () => {
        expect(saveData.userId).toBeUndefined();
    });

    it("20. you cannot get a list of tasks without a valid user id", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
        });
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        expect.assertions(1);
        try {
            await waitForRouteHandlerCompletion(index, req, saveRes);
        } catch (e) {
            expect(e.name).toBe("TypeError");
        }
    });

    it("21. Given a valid user id, index call returns 200 status", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
        });
        req.user = { id: user1.id }; // valid user id
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(index, req, saveRes);
        expect(saveRes.statusCode).toBe(200);
    });

    it("22. The returned object has a task array of length 1", async () => {
        const req = httpMocks.createRequest({
            method: "GET"
        });
        req.user = { id: user1.id }; // valid user id
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(index, req, saveRes);
        saveData = saveRes._getJSONData();
        expect(saveData.tasks.length).toBe(1);
    });

    it("23. The title in the first array object is as expected", async () => {
        const req = httpMocks.createRequest({
            method: "GET"
        });
        req.user = { id: user1.id }; // valid user id
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(index, req, saveRes);
        saveData = saveRes._getJSONData();
        expect(saveData.tasks[0].title).toBe("first task");
    });

    it("24. The first array object does not contain a userId property", async () => {
        const req = httpMocks.createRequest({
            method: "GET"
        });
        req.user = { id: user1.id }; // valid user id
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(index, req, saveRes);
        saveData = saveRes._getJSONData();
        expect(saveData.tasks[0].userId).toBeUndefined();
    });

    it("25. If you get the list of tasks using the userId from user2, you get a 404.", async () => {
        const req = httpMocks.createRequest({
            method: "GET"
        }); 
        req.user = { id: user2.id }; // valid user id, but no tasks for this user
        saveTaskId = saveData.tasks[0].id; // save the task id from user1's task
        req.task = { id: saveTaskId.toString() }; // valid task id
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(index, req, saveRes);
        expect(saveRes.statusCode).toBe(404);
    });

    it("26. You can retrieve the created task using show().", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
        });
        req.params = { id: saveTaskId.toString() };
        req.user = { id: user1.id }; // valid user id
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(show, req, saveRes);
        expect(saveRes.statusCode).toBe(200);
    });

    it("27. User2 cannot retrieve the task created by user1 using show().", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
        });
        req.params = { id: saveTaskId.toString() };
        req.user = { id: user2.id }; // valid user id, but not the owner of the task
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(show, req, saveRes);
        expect(saveRes.statusCode).toBe(404);
    });

    it("28. User1 can set the task corresponding to saveTaskId to isCompleted: true.", async () => {
        const req = httpMocks.createRequest({
            method: "PATCH",
            body: { isCompleted: true },
        });
        req.params = { id: saveTaskId.toString() };
        req.user = { id: user1.id }; // valid user id, owner of the task
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(update, req, saveRes);
        expect(saveRes.statusCode).toBe(200);
    });

    it("29. User2 cannot set the task corresponding to saveTaskId to isCompleted: true.", async () => {
        const req = httpMocks.createRequest({
            method: "PATCH",
            body: { isCompleted: true },
        });
        req.params = { id: saveTaskId.toString() };
        req.user = { id: user2.id }; // valid user id, but not the owner of the task
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(update, req, saveRes);
        expect(saveRes.statusCode).toBe(404);
    });

    it("30. User2 cannot delete the task corresponding to saveTaskId.", async () => {
        const req = httpMocks.createRequest({
            method: "DELETE",
        });
        req.params = { id: saveTaskId.toString() };
        req.user = { id: user2.id }; // valid user id, but not the owner of the task
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(deleteTask, req, saveRes);
        expect(saveRes.statusCode).toBe(404);
    }); 

    it("31. User1 can delete the task corresponding to saveTaskId.", async () => {
        const req = httpMocks.createRequest({
            method: "DELETE",
        });
        req.params = { id: saveTaskId.toString() };
        req.user = { id: user1.id }; // valid user id, owner of the task
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(deleteTask, req, saveRes);
        expect(saveRes.statusCode).toBe(200);
    });

    it("32. After delting, User1 cannot retrieve the task for that id.", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
        });
        req.params = { id: saveTaskId.toString() };
        req.user = { id: user1.id }; // valid user id, owner of the task
        saveRes = httpMocks.createResponse({ eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(show, req, saveRes);
        expect(saveRes.statusCode).toBe(404);
    });
   
    
});
