import { WatchRoomLobbyClient } from "@/components/room/WatchRoomLobbyClient";

export const metadata = {
  title: "Xem chung",
  description: "Tạo phòng xem chung có mật khẩu và đồng bộ phát phim cùng bạn bè.",
};

export default function WatchTogetherLobbyPage() {
  return <WatchRoomLobbyClient />;
}
