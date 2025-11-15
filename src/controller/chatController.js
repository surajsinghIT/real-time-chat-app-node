const Message = require('../models/Message');
const User = require('../models/User');

exports.getMessages = async (req, res) => {
  try {
    const { id: userId } = req.user;
    const { recipient } = req.query;

    let messages;

    if (recipient) {
      messages = await Message.find({
        $or: [
          { sender: userId, recipient },
          { sender: recipient, recipient: userId }
        ],
      })
      .populate('sender', 'username')   // ⭐ populate username
      .sort({ createdAt: 1 });

    } else {
      messages = await Message.find({ isPrivate: false })
        .populate('sender', 'username') // ⭐ populate username
        .sort({ createdAt: 1 });
    }

    // ⭐ Add senderName in API response
    const formattedMessages = messages.map(msg => ({
      ...msg._doc,
      senderName: msg.sender?.username || "Unknown",
    }));

    res.json(formattedMessages);

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};
