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
// 1. Директорія кешу (робимо абсолютний шлях)
// ------------------------
const cacheDir = path.isAbsolute(options.cache)
  ? options.cache
  : path.join(process.cwd(), options.cache);

if (!fs.existsSync(cacheDir)) {
  fs.mkdirSync(cacheDir, { recursive: true });
  console.log(`Директорію кеша створено: ${cacheDir}`);
}

// ------------------------
// 2. Express + middleware
// ------------------------
const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Статика з папки public (index.html, RegisterForm.html, SearchForm.html)
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// ------------------------
// 3. Multer (збереження фото в cacheDir)
// ------------------------
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, cacheDir);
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
// 4. “БД” в пам’яті
// ------------------------
let inventory = [];
let currentId = 1;

// ------------------------
// 5. Маршрути
// ------------------------

// Головна сторінка
app.get('/', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Форма реєстрації (дублюємо, хоча статичка і так віддасть)
app.get('/RegisterForm.html', (req, res) => {
  res.sendFile(path.join(publicDir, 'RegisterForm.html'));
});

// Форма пошуку
app.get('/SearchForm.html', (req, res) => {
  res.sendFile(path.join(publicDir, 'SearchForm.html'));
});

// ------------------------
// POST /register — додати предмет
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

  // Повертаємо JSON (зручно для Postman і для звіту)
  return res.status(201).json({
    message: 'Предмет інвентарю успішно зареєстровано',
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

// ------------------------
// GET /inventory — список всіх предметів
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
// GET /inventory/:id — один предмет
// ------------------------
app.get('/inventory/:id', (req, res) => {
  const itemId = parseInt(req.params.id, 10);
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
// PUT /inventory/:id — оновити name/description
// ------------------------
app.put('/inventory/:id', (req, res) => {
  const itemId = parseInt(req.params.id, 10);
  const item = inventory.find(i => i.id === itemId);

  if (!item) {
    return res.status(404).send('Не знайдено');
  }

  const { inventory_name, description } = req.body;

  if (inventory_name !== undefined) {
    item.inventory_name = inventory_name;
  }
  if (description !== undefined) {
    item.description = description;
  }

  res.status(200).json({
    message: 'Інвентаризований предмет успішно оновлено',
    item: {
      id: item.id,
      inventory_name: item.inventory_name,
      description: item.description,
      photo_url: item.photo
        ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
        : null
    }
  });
});

// ------------------------
// GET /inventory/:id/photo — отримати фото
// ------------------------
app.get('/inventory/:id/photo', (req, res) => {
  const itemId = parseInt(req.params.id, 10);
  const item = inventory.find(i => i.id === itemId);

  if (!item || !item.photo) {
    return res.status(404).send('Не знайдено');
  }

  const photoPath = path.join(cacheDir, item.photo);

  if (!fs.existsSync(photoPath)) {
    return res.status(404).send('Не знайдено');
  }

  const absolutePath = path.resolve(photoPath);
  res.sendFile(absolutePath);
});

// ------------------------
// PUT /inventory/:id/photo — оновити фото
// ------------------------
app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
  const itemId = parseInt(req.params.id, 10);
  const item = inventory.find(i => i.id === itemId);

  if (!item) {
    return res.status(404).send('Не знайдено');
  }

  // Видаляємо старе фото, якщо було
  if (item.photo) {
    const oldPhotoPath = path.join(cacheDir, item.photo);
    if (fs.existsSync(oldPhotoPath)) {
      fs.unlinkSync(oldPhotoPath);
    }
  }

  item.photo = req.file ? req.file.filename : null;

  res.status(200).json({
    message: 'Фото успішно оновлено',
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  });
});

// ------------------------
// DELETE /inventory/:id — видалити предмет
// ------------------------
app.delete('/inventory/:id', (req, res) => {
  const itemId = parseInt(req.params.id, 10);
  const itemIndex = inventory.findIndex(i => i.id === itemId);

  if (itemIndex === -1) {
    return res.status(404).send('Не знайдено');
  }

  const item = inventory[itemIndex];

  // Видаляємо фото, якщо було
  if (item.photo) {
    const photoPath = path.join(cacheDir, item.photo);
    if (fs.existsSync(photoPath)) {
      fs.unlinkSync(photoPath);
    }
  }

  inventory.splice(itemIndex, 1);

  res.status(200).json({
    message: 'Інвентаризований предмет успішно видалено'
  });
});

// ------------------------
// POST /search — пошук за id
// ------------------------
app.post('/search', (req, res) => {
  const itemId = parseInt(req.body.id, 10);
  const hasPhoto =
    req.body.has_photo === 'on' || req.body.has_photo === 'true';

  const item = inventory.find(i => i.id === itemId);

  if (!item) {
    return res.status(404).send('Не знайдено');
  }

  let description = item.description;

  if (hasPhoto && item.photo) {
    const photoUrl = `http://${options.host}:${options.port}/inventory/${item.id}/photo`;
    description += `\n\nPhoto: ${photoUrl}`;
  }

  res.status(200).json({
    id: item.id,
    inventory_name: item.inventory_name,
    description,
    photo_url: item.photo
      ? `http://${options.host}:${options.port}/inventory/${item.id}/photo`
      : null
  });
});

// ------------------------
// 6. Обробка неоголошених маршрутів / методів
// ------------------------
app.use((req, res) => {
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) {
    return res.status(405).send('Method not allowed');
  }
  res.status(404).send('Not found');
});

// ------------------------
// 7. Запуск сервера
// ------------------------
app.listen(options.port, options.host, () => {
  console.log(`Сервер працює на http://${options.host}:${options.port}/`);
  console.log(`Директорія кешу: ${cacheDir}`);
});
    