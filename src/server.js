const express = require('express');
const http = require('http');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Server } = require('socket.io');
const User = require('./models/User');
const Message = require('./models/Message');
const authRoutes = require('./routes/authRoutes');
const chatRoutes = require('./routes/chatRoutes');
const authMiddleware = require('./middleware/authMiddleware');

require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use(cors());
app.use(express.json());

// MongoDB connection
mongoose.connect(process.env.MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => console.log('MongoDB connected'))
.catch(err => console.log(err));

app.use('/api/auth', authRoutes);
app.use('/api/chat', authMiddleware, chatRoutes);

const onlineUsers = new Map();

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('Authentication error'));

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    socket.userId = payload.id;
    socket.userName = payload.username; // Ensure the token payload includes username
    next();
  } catch (err) {
    next(new Error('Authentication error'));
  }
});


io.on('connection', (socket) => {
  console.log('User connected:', socket.userName);
  const userId = socket.userId;
  const userName = socket.userName; // get from DB or token, e.g.

  // Store user details
  onlineUsers.set(userId, { id: userId, username: userName, socketId: socket.id });

  // Emit complete user info array (not just IDs)
  io.emit('onlineUsers', Array.from(onlineUsers.values()));

  socket.on('typing', ({ to, isTyping }) => {
    if (to) {
      const toSocketId = onlineUsers.get(to);
      if (toSocketId) {
        io.to(toSocketId).emit('typing', { from: socket.userId, isTyping });
      }
    } else {
      socket.broadcast.emit('typing', { from: socket.userId, isTyping });
    }
  });

  socket.on('sendMessage', async ({ to, content, isPrivate }) => {
  const message = new Message({
    sender: socket.userId,
    recipient: isPrivate ? to : null,
    content,
    isPrivate,
    createdAt: new Date(),
  });

  await message.save();

  // Add username before sending to client
  const formattedMessage = {
    ...message.toObject(),
    senderName: socket.userName,
  };

  if (isPrivate) {
    const toUser = onlineUsers.get(to);
    if (toUser) {
      io.to(toUser.socketId).emit('receiveMessage', formattedMessage);
    }
    socket.emit('receiveMessage', formattedMessage);
  } else {
    io.emit('receiveMessage', formattedMessage);
  }
});


  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.userId);
    onlineUsers.delete(socket.userId);
    io.emit('onlineUsers', Array.from(onlineUsers.keys()));
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
