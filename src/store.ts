import fs from "node:fs";
import path from "node:path";

export type ChannelRecord = {
  userId: string;
  channelId: string;
};

type StoreData = {
  channels: ChannelRecord[];
};

const dataDir = path.join(process.cwd(), "data");
const file = path.join(dataDir, "channels.json");

function read(): StoreData {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(file)) return { channels: [] };
  return JSON.parse(fs.readFileSync(file, "utf8")) as StoreData;
}

function write(data: StoreData) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

export function getChannel(userId: string): ChannelRecord | undefined {
  return read().channels.find((x) => x.userId === userId);
}

export function setChannel(userId: string, channelId: string) {
  const data = read();
  data.channels = data.channels.filter((x) => x.userId !== userId);
  data.channels.push({ userId, channelId });
  write(data);
}

export function removeChannel(userId: string) {
  const data = read();
  data.channels = data.channels.filter((x) => x.userId !== userId);
  write(data);
}

export function allChannels(): ChannelRecord[] {
  return read().channels;
}
