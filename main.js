const { Command } = require('commander');
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const program = new Command();

program
  .requiredOption('-H, --host <host>', 'адреса сервера')
  .requiredOption('-p, --port <port>', 'порт сервера')
  .requiredOption('-c, --cache <path>', 'шлях до директорії кешу');

program.parse(process.argv);

const options = program.opts();

// ------------------------
// 1. Створення директорій
// ------------------------
if (!fs.existsSync(options.cache)) {
  fs.mkdirSync(options.cache, { recursive: true });
  console.log(`Директорію кеша створено: ${options.cache}`);
}

const publicDir = path.join(__dirname, 'public');

// ------------------------
// 2. Ініціалізація Express
// ------------------------
const app = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Статика (RegisterForm.html, SearchForm.html, index.html)
app.use(express.static(publicDir));

// ------------------------
// 3. Multer (фото)
// ------------------------
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, options.cache);
  },
  filename: (req, file, cb) => {
    const uniqueName =
      Date.now() +
      '-' +
      Math.round(Math.random() * 1e9) +
      path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const upload = multer({ storage });

// ------------------------
// 4. Інвентаризація
// ------------------------
let inventory = [];
let currentId = 1;

// ------------------------
// 5. Маршрути
// ------------------------

// ГОЛОВНА СТОРІНКА
app.get('/', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

// ФОРМА — реєстрація
app.get('/RegisterForm.html', (req, res) => {
  res.sendFile(path.join(publicDir, 'RegisterForm.html'));
});

// ФОРМА — пошук
app.get('/SearchForm.html', (req, res) => {
  res.sendFile(path.join(publicDir, 'SearchForm.html'));
});

// ------------------------
// POST /register
// ------------------------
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

  // 🔥 ПЕРЕХІД НА ГОЛОВНУ ПІСЛЯ РЕЄСТРАЦІЇ
  return res.redirect('/');
});

// ------------------------
// GET /inventory
// ------------------------
app.get('/inventory', (req, res) => {
  const inventoryList = inventory.map(item => ({
    id: item.id,
    inventory_name: item.inventory_name,
    description: item.description,
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  }));

  res.status(200).json(inventoryList);
});

// ------------------------
// GET /inventory/:id
// ------------------------
app.get('/inventory/:id', (req, res) => {
  const itemId = parseInt(req.params.id);
  const item = inventory.find(i => i.id === itemId);

  if (!item) {
    return res.status(404).send('Не знайдено');
  }

  res.status(200).json({
    id: item.id,
    inventory_name: item.inventory_name,
    description: item.description,
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  });
});

// ------------------------
// GET /inventory/:id/photo
// ------------------------
app.get('/inventory/:id/photo', (req, res) => {
  const itemId = parseInt(req.params.id);
  const item = inventory.find(i => i.id === itemId);

  if (!item || !item.photo) {
    return res.status(404).send('Не знайдено');
  }

  const photoPath = path.join(options.cache, item.photo);

  if (!fs.existsSync(photoPath)) {
    return res.status(404).send('Не знайдено');
  }

  res.sendFile(photoPath);
});

// ------------------------
// PUT /inventory/:id/photo
// ------------------------
app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
  const itemId = parseInt(req.params.id);
  const item = inventory.find(i => i.id === itemId);

  if (!item) return res.status(404).send('Не знайдено');

  if (item.photo) {
    const oldPhotoPath = path.join(options.cache, item.photo);
    if (fs.existsSync(oldPhotoPath)) {
      fs.unlinkSync(oldPhotoPath);
    }
  }

  item.photo = req.file ? req.file.filename : null;

  res.json({
    message: 'Фото успішно оновлено',
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  });
});

// ------------------------
// DELETE /inventory/:id
// ------------------------
app.delete('/inventory/:id', (req, res) => {
  const itemId = parseInt(req.params.id);
  const index = inventory.findIndex(i => i.id === itemId);

  if (index === -1) return res.status(404).send('Не знайдено');

  const item = inventory[index];

  if (item.photo) {
    const photoPath = path.join(options.cache, item.photo);
    if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
  }

  inventory.splice(index, 1);

  res.json({ message: 'Інвентарний предмет успішно видалено' });
});

// ------------------------
// POST /search
// ------------------------
app.post('/search', (req, res) => {
  const itemId = parseInt(req.body.id);
  const hasPhoto =
    req.body.has_photo === 'on' || req.body.has_photo === 'true';

  const item = inventory.find(i => i.id === itemId);

  if (!item) return res.status(404).send('Не знайдено');

  let description = item.description;

  if (hasPhoto && item.photo) {
    description += `\n\nPhoto: http://${options.host}:${options.port}/inventory/${item.id}/photo`;
  }

  res.json({
    id: item.id,
    inventory_name: item.inventory_name,
    description,
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  });
});

// ------------------------
// 6. Запуск сервера
// ------------------------
app.listen(options.port, options.host, () => {
  console.log(`Сервер працює на http://${options.host}:${options.port}/`);
  console.log(`Директорія кешу: ${options.cache}`);
});
