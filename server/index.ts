import { startServer } from "./api.js";

const port = Number(process.env.PORT ?? 3000);
startServer(port).then((s) => {
  const addr = s.address();
  console.log(`Vapt-Vupt API em http://localhost:${typeof addr === "object" ? addr?.port : port}`);
});