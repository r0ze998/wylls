// English for frontier/fagain-text.mjs, merged when both have come (frontier/fagain-load.mjs): when a refused request can be
// made again. Japanese is the source language, inline in the module. Not one of lang.mjs's eager groups, so the walletless
// demo's first load does not hold it. (launch-lane3, 2026-12-26)
export default {
  '{0} を過ぎたら、もう一度押してください。': 'Try again after {0}.',
  '{0} 秒ほど待ってから、もう一度押してください。': 'Wait about {0} seconds, then try again.',
  '無料で参加できる枠は、いまは空いていません。': 'No free place to join is open right now.',
  '同じネットワークからの無料の参加は、いまは受け付けられません。': 'No more free joins from your network right now.',
  '最初の村を無料で置ける枠は、いまは空いていません。何も送っていません。': 'No free place for a first village is open right now. Nothing was sent.',
  '同じネットワークからの無料の最初の村は、いまは受け付けられません。何も送っていません。': 'No more free first villages from your network right now. Nothing was sent.',
  '無料で置ける最初の村は、一人に一つです。この鍵ではもう使いました。何も送っていません。': 'Each player gets one free first village, and you have had yours. Nothing was sent.',
  'もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。{0} を過ぎると、また運営が払えます。': 'Press again and your own key pays the fee and rent and places the village. After {0} the operator can pay again.',
  '運営が手数料を立て替える命令の枠は、いまは空いていません。': 'The operator cannot pay the fees of more orders right now.',
  'あなたが手数料なしで送れる命令は、いまは残っていません。': 'You have no more orders without a fee right now.',
  '同じネットワークから手数料なしで送れる命令は、いまは残っていません。': 'Your network has no more orders without a fee right now.',
  '運営が費用を立て替える進軍の枠は、いまは空いていません。': 'The operator cannot pay for more marches right now.',
  'あなたが費用なしで出せる進軍は、いまは残っていません。': 'You have no more free marches right now.',
  '今日送れる操作の回数を使い切りました。': 'You have used up the actions you can send today.',
  '送信が速すぎます。': 'Sending too fast.',
  '前に送った分の結果を、まだ確かめています。今回は何も送っていません。': 'The result of the one sent before is still being checked. Nothing was sent this time.',
  '世界とのやり取りが混み合っています。何も送っていません。': 'The world is very busy right now. Nothing was sent.',
  'サーバーが応じませんでした。': 'The server did not answer.',
  'いまは、準備なしの参加の空きがありません。遅くとも {0} には、また空きます。': 'No place to join without any setup is free right now. Places open again by {0} at the latest.',
  '準備なしで参加できるか、確かめられませんでした。少したつと、自動でもう一度確かめます。': 'Could not check whether you can join without any setup. This page checks again by itself shortly.',
  // (fagain-text.mjs noAnswer, asking: the gateway has not answered since the page was opened)
  'いまは、参加の受付から返事がありません。このページが自分で確かめ続けるので、読み込み直さなくて大丈夫です。': 'The entrance is not answering right now. This page keeps checking by itself, so there is no need to reload.',
  '先に、サーバーの返事を待っています…': 'First waiting for the server to answer…',
  // (fagain-text.mjs GUEST: to a player without a wallet)
  '運営は、いま命令の手数料を払っていません。また払うようになるまで、この村への命令は送れません。': 'The operator is not paying the fees of orders right now. Until it does again, this village cannot take orders.',
  'この進軍は、運営が払う費用の上限を超えるので、送れませんでした。': 'This march costs more than the operator pays, so it was not sent.',
  'この村は、いまは別の鍵で動いています。このブラウザからは送れません。': 'This village is run with another key now, so this browser cannot send its orders.',
  'この村を動かす鍵の期限が切れています。': 'The key that runs this village has run out.',
  '少し待ってから、もう一度押してください。': 'Wait a little, then press again.',
  '先に、この村を動かす鍵の期限を延ばしています…': 'First giving the key that runs this village more time…',
  '命令が世界に届いたかどうかは、まだわかりません。': 'Whether the order reached the world is not known yet.',
  '届いていれば、少したつと画面に出ます。出なければ、もう一度押してください。': 'If it did, it shows here in a moment; if it does not, press again.',
  'この命令は、世界に受け付けられませんでした。何も変わっていません。': 'The world did not accept this order, and nothing has changed.',
  '画面を見直してから、もう一度押してください。': 'Look at the page once more, then press again.',
  'このページが古くなっているようです。': 'This page seems to be out of date.',
  '読み込み直してから、もう一度送ってください。': 'Reload it, then send again.',
  // (fagain-text.mjs farHome: the first village would stand far from everybody)
  'この国には、ほかの村に近い土地がいまは空いていません。': 'This nation has no free land near other villages right now.',
  '最初の村は、ほかの村から遠く離れた土地に建ちます。1回の進軍では、どの村にも届きません。': 'Your first village will stand far from every other village: a single march reaches none of them.',
  '近くで始めたい時は、ほかの国も見てください。': 'To start near others, look at the other nations too.',
  // (fagain-text.mjs marchShut: this world does not pay marches yet)
  'この世界の進軍は、まだ開放されていません。開放されたら、ここからそのまま出せます。収穫・建設・訓練・編成は、いまもできます。': 'Marches are not open in this world yet. Once they open, you can send them from here. Harvesting, building, training and forming up all work now.',
};
