import express from 'express';
const app = express();
const router = express.Router();
const PORT = 3000;

app.get('/', (req: any, res: any) => {
  res.send('Hello from Router');
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.listen(PORT, () => {
  console.log(`Router Server listening on port ${PORT}`);
});