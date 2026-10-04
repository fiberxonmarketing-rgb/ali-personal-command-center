export default async function handler(req, res) {
  res.status(200).json({
    status: "online",
    service: "ALI Personal Command Center",
    message: "Backend is working"
  });
}
