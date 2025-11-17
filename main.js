const { Command } = require('commander');
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');

const program = new Command();

program
  .requiredOption('-H, --host <host>', 'адреса сервера')
  .requiredOption('-p, --port <port>', 'порт сервера')
  .requiredOption('-c, --cache <path>', 'шлях до директорії кешу');

program.parse(process.argv);
const options = program.opts();

// абсолютний шлях до кешу
const cacheDir = path.isAbsolute(options.cache)
  ? options.cache
  : path.join(process.cwd(), options.cache);

if (!fs.existsSync(cacheDir)) {
  fs.mkdirSync(cacheDir, { recursive: true });
  console.log(`Директорію кеша створено: ${cacheDir}`);
}

// express
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// папка public
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// multer — збереження фото
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, cacheDir),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// "БД" у памʼяті
let inventory = [];
let currentId = 1;

// swagger конфіг
const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'inventory service api',
      version: '1.0.0',
      description: 'лабораторна робота №6'
    },
    servers: [
      { url: `http://${options.host}:${options.port}` }
    ]
  },
  apis: ['./main.js']
});

app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));


// головна сторінка
app.get('/', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});


// POST /register
/**
 * @swagger
 * /register:
 *   post:
 *     summary: додати предмет
 *     description: – створює предмет, приймає multipart/form-data  
 *       – може містити фото
 *     consumes:
 *       - multipart/form-data
 *     parameters:
 *       - in: formData
 *         name: inventory_name
 *         type: string
 *         required: true
 *       - in: formData
 *         name: description
 *         type: string
 *       - in: formData
 *         name: photo
 *         type: file
 *     responses:
 *       201:
 *         description: предмет створено
 *       400:
 *         description: неправильні дані
 */
app.post('/register', upload.single('photo'), (req, res) => {
  const { inventory_name, description } = req.body;

  if (!inventory_name || inventory_name.trim() === '') {
    return res.status(400).send('Bad Request: inventory_name is required');
  }

  const newItem = {
    id: currentId++,
    inventory_name: inventory_name.trim(),
    description: description || '',
    photo: req.file ? req.file.filename : null
  };

  inventory.push(newItem);

  res.status(201).json({
    message: 'предмет інвентарю створено',
    item: {
      id: newItem.id,
      inventory_name: newItem.inventory_name,
      description: newItem.description,
      photo_url: newItem.photo
        ? `http://${options.host}:${options.port}/inventory/${newItem.id}/photo`
        : null
    }
  });
});


// GET /inventory
/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: отримати всі предмети
 *     description: – повертає список інвентарю  
 *       – включає id, назву, опис і посилання на фото
 *     responses:
 *       200:
 *         description: список предметів
 */
app.get('/inventory', (req, res) => {
  const list = inventory.map(i => ({
    id: i.id,
    inventory_name: i.inventory_name,
    description: i.description,
    photo_url: i.photo
      ? `http://${options.host}:${options.port}/inventory/${i.id}/photo`
      : null
  }));
  res.status(200).json(list);
});


// GET /inventory/:id
/**
 * @swagger
 * /inventory/{id}:
 *   get:
 *     summary: отримати предмет за id
 *     description: – повертає один предмет  
 *       – якщо id неправильний, повертає 404
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: знайдено
 *       404:
 *         description: не знайдено
 */
app.get('/inventory/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const item = inventory.find(i => i.id === id);
  if (!item) return res.status(404).send('Не знайдено');

  res.status(200).json({
    id: item.id,
    inventory_name: item.inventory_name,
    description: item.description,
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  });
});


// PUT /inventory/:id
/**
 * @swagger
 * /inventory/{id}:
 *   put:
 *     summary: оновити предмет
 *     description: – змінює назву та опис  
 *       – приймає json
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               inventory_name:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       200:
 *         description: оновлено
 *       404:
 *         description: не знайдено
 */
app.put('/inventory/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const item = inventory.find(i => i.id === id);
  if (!item) return res.status(404).send('Не знайдено');

  const { inventory_name, description } = req.body;

  if (inventory_name !== undefined) item.inventory_name = inventory_name;
  if (description !== undefined) item.description = description;

  res.status(200).json({
    message: 'оновлено',
    item
  });
});


// GET /inventory/:id/photo
/**
 * @swagger
 * /inventory/{id}/photo:
 *   get:
 *     summary: отримати фото предмета
 *     description: – повертає зображення  
 *       – якщо немає, повертає 404
 *     parameters:
 *       - in: path
 *         name: id
 *     responses:
 *       200:
 *         description: фото відправлено
 *       404:
 *         description: фото не знайдено
 */
app.get('/inventory/:id/photo', (req, res) => {
  const id = parseInt(req.params.id);
  const item = inventory.find(i => i.id === id);

  if (!item || !item.photo) return res.status(404).send('Не знайдено');

  const photoPath = path.resolve(path.join(cacheDir, item.photo));
  if (!fs.existsSync(photoPath)) return res.status(404).send('Не знайдено');

  res.sendFile(photoPath);
});


// PUT /inventory/:id/photo
/**
 * @swagger
 * /inventory/{id}/photo:
 *   put:
 *     summary: оновити фото предмета
 *     description: – замінює старе фото  
 *       – приймає multipart/form-data
 *     consumes:
 *       - multipart/form-data
 *     parameters:
 *       - in: path
 *         name: id
 *       - in: formData
 *         name: photo
 *         type: file
 *     responses:
 *       200:
 *         description: фото оновлено
 *       404:
 *         description: не знайдено
 */
app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
  const id = parseInt(req.params.id);
  const item = inventory.find(i => i.id === id);
  if (!item) return res.status(404).send('Не знайдено');

  if (item.photo) {
    const oldPath = path.join(cacheDir, item.photo);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }

  item.photo = req.file ? req.file.filename : null;

  res.status(200).json({
    message: 'фото оновлено',
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  });
});


// DELETE /inventory/:id
/**
 * @swagger
 * /inventory/{id}:
 *   delete:
 *     summary: видалити предмет
 *     description: – видаляє предмет і фото
 *     parameters:
 *       - in: path
 *         name: id
 *     responses:
 *       200:
 *         description: видалено
 *       404:
 *         description: не знайдено
 */
app.delete('/inventory/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const index = inventory.findIndex(i => i.id === id);
  if (index === -1) return res.status(404).send('Не знайдено');

  const item = inventory[index];

  if (item.photo) {
    const photoPath = path.join(cacheDir, item.photo);
    if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
  }

  inventory.splice(index, 1);
  res.status(200).json({ message: 'видалено' });
});


// POST /search
/**
 * @swagger
 * /search:
 *   post:
 *     summary: пошук предмета
 *     description: – шукає предмет за id  
 *       – може повертати посилання на фото
 *     requestBody:
 *       content:
 *         application/x-www-form-urlencoded:
 *           schema:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               has_photo:
 *                 type: string
 *     responses:
 *       200:
 *         description: знайдено
 *       404:
 *         description: не знайдено
 */
app.post('/search', (req, res) => {
  const id = parseInt(req.body.id);
  const has = req.body.has_photo === 'on' || req.body.has_photo === 'true';

  const item = inventory.find(i => i.id === id);
  if (!item) return res.status(404).send('Не знайдено');

  let desc = item.description;

  if (has && item.photo) {
    desc += `\n\nPhoto: http://${options.host}:${options.port}/inventory/${item.id}/photo`;
  }

  res.status(200).json({
    id: item.id,
    inventory_name: item.inventory_name,
    description: desc,
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  });
});


// запуск сервера
app.listen(options.port, options.host, () => {
  console.log(`Сервер працює: http://${options.host}:${options.port}`);
  console.log(`cache: ${cacheDir}`);
});
