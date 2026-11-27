import { afterAll } from "vitest";
import { disconnectTestPrisma } from "../helpers/testApp.js";

afterAll(async () => {
  await disconnectTestPrisma();
});
