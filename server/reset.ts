import { migrate, resetDatabase } from "./db.js";
await migrate();
await resetDatabase();
console.log("Cenário de demonstração reiniciado.");