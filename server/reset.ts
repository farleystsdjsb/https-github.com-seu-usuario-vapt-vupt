import { migrate, resetDatabase } from "./db.js";
migrate();
resetDatabase();
console.log("Cenário de demonstração reiniciado.");