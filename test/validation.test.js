const { userSchema } = require("../validation/userSchema");
const { taskSchema, patchTaskSchema } = require("../validation/taskSchema");

describe("user object validation tests", () => {
  it("1. doesn't permit a trivial password", () => {
    const { error } = userSchema.validate(
      { name: "Bob", email: "bob@sample.com", password: "password" },
      { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "password"),
    ).toBeDefined();
  });

  it("2. doesn't permit missing email field ", () => {
    const { error } = userSchema.validate(
      { name: "Bob", password: "bob123#!" },
      { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "email"),
    ).toBeDefined();
  });

  it ("3. doesn't permit an invalid email",() => {
    const { error } = userSchema.validate(
        { name: "Bob", email: "bob@sample", password: "bob123#!" },
        { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "email"),
    ).toBeDefined();
  });

  it("4. doesn't permit a missing password",() => {
    const {error } = userSchema.validate(
        { name: "Bob", email: "bob@sample.com" },
        { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "password"),
    ).toBeDefined();
  });

  it("5. doesn't permit a missing name", () => {
    const {error } = userSchema.validate(
        { email:"bob@sample.com", password: "bob123#!" },
        { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "name"),
    ).toBeDefined();
  });

  it("6. doesn't permit an invalid name",() => {
    const {error } = userSchema.validate(
        { name: "Bo", email: "bob@sample.com", password: "bob123#!" },
        { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "name"),
    ).toBeDefined();
  });

  it("7. permits a valid user object",() => {
    const {error } = userSchema.validate(
        { name: "Bob", email: "bob@sample.com", password: "bob123#!" },
        { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "name"),
    ).toBeUndefined();
  });
});

describe("task object validation tests", () => {
  it("8. doesn't permit a missing title", () => {
    const { error } = taskSchema.validate(
      { isCompleted: false },
      { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "title"),
    ).toBeDefined();
  });

   it("9. isCompleted value must be valid if specified", () => {
    const { error } = taskSchema.validate(
      { title: "This is a sample task", isCompleted: "N/A" },
      { abortEarly: false },
    );
    expect(
        error.details.find((detail) => detail.context.key == "isCompleted"),
    ).toBeDefined();
  });

  it("10. if isCompleted is not specified and the rest of the object is valid, a valid default vaue of false should be used ", () => {
    const { value } = taskSchema.validate(
      { title: "This is a sample task" },
      { abortEarly: false },
    );
    expect(value.isCompleted).toBe(false);
  });

   it("11. if isCompleted in the provided object has a value true, it remains true after validation", () => {
    const { value } = taskSchema.validate(
      { title: "This is a sample task", isCompleted: true },
      { abortEarly: false },
    );
    expect(value.isCompleted).toBe(true);
    });
});

describe("patch task object validation tests", () => {

  it("12. the patchSchema does not require a title value", () => {
    const { value } = patchTaskSchema.validate(
      { isCompleted: true, priority: "high" },
      { abortEarly: false },
    );
    expect(value.title).toBeUndefined();
  });

  it("13. If no value is provided for isCompleted this remains undefined in the returned value", () => {
    const { value } = patchTaskSchema.validate(
      { title: "Sample task", priority: "high" },
      { abortEarly: false },
    );
    expect(value.isCompleted).toBeUndefined();
  });
});