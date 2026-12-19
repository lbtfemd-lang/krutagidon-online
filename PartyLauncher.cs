using System;
using System.IO;
using System.Windows.Forms;
using System.Diagnostics;
using System.Drawing;
using System.Net.NetworkInformation;
using System.Linq;
using System.Threading;
class StartGame: Form {
 Process child; string link; Label status; Button net,copy,test; string invite;
 Color bg=Color.FromArgb(21,15,32),orange=Color.FromArgb(255,144,65);
 Label caption(string t,int y,int size,Color c){
 var a=new Label{Text=t,ForeColor=c,AutoSize=false,Location=new Point(28,y),Size=new Size(500,44),Font=new Font("Segoe UI",size,FontStyle.Regular)};Controls.Add(a);return a;
 }
 Button choice(string t,int y,bool hot){
 var b=new Button{Text=t,Location=new Point(28,y),Size=new Size(484,56),BackColor=hot?orange:Color.FromArgb(58,38,86),ForeColor=hot?bg:Color.White,Font=new Font("Segoe UI",14,FontStyle.Bold),Cursor=Cursors.Hand,FlatStyle=FlatStyle.Flat};b.FlatAppearance.BorderSize=0;Controls.Add(b);return b;
 }
 void open(string url){try{Process.Start(new ProcessStartInfo(url){UseShellExecute=true});}catch(Exception e){MessageBox.Show(e.Message);}}
 void network(bool local){
 Button launch=local?test:net;
 if(child!=null&&!child.HasExited){if(link!=null)open(link);return;}
 if(!local&&!NetworkInterface.GetAllNetworkInterfaces().Any(a=>a.Name.Equals("Radmin VPN",StringComparison.OrdinalIgnoreCase)&&a.OperationalStatus==OperationalStatus.Up)){status.Text="Включи Radmin VPN и подключись к сети друзей.";return;}
 try{
 link=null;status.Text="Открываю комнату…";test.Enabled=net.Enabled=false;
 child=new Process();child.StartInfo=new ProcessStartInfo("node.exe",local?"server.js --local --launcher":"server.js --launcher"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,StandardOutputEncoding=System.Text.Encoding.UTF8};
 child.EnableRaisingEvents=true;
 child.OutputDataReceived+=(s,e)=>{
 if(e.Data!=null&&e.Data.StartsWith("LOBBY ")&&IsHandleCreated)BeginInvoke((Action)(()=>{if(local){status.Text="Локальный тест. В лобби "+e.Data.Split(' ')[2]+" из 5.";return;}invite=e.Data.Split(' ')[1];copy.Visible=true;copy.Text="Скопировать приглашение";status.Text="Сервер работает. В лобби "+e.Data.Split(' ')[2]+" из 5."; }));
 if(e.Data=="GAME"&&IsHandleCreated)BeginInvoke((Action)(()=>{copy.Visible=false;status.Text="Сервер работает. Оставь это окно открытым.";}));
 if(e.Data!=null&&e.Data.StartsWith("http://")&&!IsDisposed)BeginInvoke((Action)(()=>{link=e.Data;launch.Text=local?"Вернуться в локальный тест":"Вернуться в комнату";launch.Enabled=true;status.Text="Сервер работает. Оставь это окно открытым.";open(link);}));};
 child.Exited+=(s,e)=>{if(!IsDisposed&&IsHandleCreated)BeginInvoke((Action)(()=>{copy.Visible=false;test.Enabled=net.Enabled=true;test.Text="Локальный тест на 2–5 игроков";net.Text="Играть с друзьями";status.Text=local?"Проверь, свободен ли локальный порт 18746.":"Сервер остановлен. Проверь Radmin VPN и порт 18745.";}));};
 child.Start();child.BeginOutputReadLine();
 }catch{child=null;test.Enabled=net.Enabled=true;status.Text="Не удалось запустить Node.js. Проверь установку.";}
 }
 StartGame(){
 Text="Крутагидон • Игра с друзьями";AutoScaleMode=AutoScaleMode.Dpi;ClientSize=new Size(540,541);FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;BackColor=bg;
 caption("КРУТАГИДОН",18,24,orange).Font=new Font("Impact",26,FontStyle.Italic);
 choice("Быстрая игра за двоих",417,false).Click+=(s,e)=>open(Path.GetFullPath("Играть.html"));
 caption("Базовая игра в одной вкладке, без сервера.",480,11,Color.Lavender);
 net=choice("Играть с друзьями",88,true);net.Click+=(s,e)=>network(false);
 caption("Создай комнату и отправь ссылку друзьям в Radmin VPN.",151,11,Color.Lavender);
 test=choice("Локальный тест на 2–5 игроков",300,false);
 test.Click+=(s,e)=>network(true);
 caption("База или дополнение. Каждое место в своей вкладке. Без VPN.",363,11,Color.Lavender);
 copy=choice("Скопировать приглашение",231,false);copy.Visible=false;
 copy.Click+=(s,e)=>{try{Clipboard.SetText(invite);copy.Text="Ссылка скопирована";}catch{copy.Text="Скопируй ссылку из лобби";}};
 status=caption(NetworkInterface.GetAllNetworkInterfaces().Any(a=>a.Name.Equals("Radmin VPN",StringComparison.OrdinalIgnoreCase)&&a.OperationalStatus==OperationalStatus.Up)?"Radmin VPN подключён":"Включи Radmin VPN для игры с друзьями",187,11,orange);
 FormClosing+=(s,e)=>{if(child!=null&&!child.HasExited){if(MessageBox.Show("Остановить сервер? Партия сохранится.","Крутагидон",MessageBoxButtons.YesNo)!=DialogResult.Yes)e.Cancel=true;else child.Kill();}};
 }
 [STAThread] static void Main(string[] args){
 Directory.SetCurrentDirectory(AppDomain.CurrentDomain.BaseDirectory);
 Application.EnableVisualStyles();
 if(!File.Exists("Играть.html")||!File.Exists("server.js")||!File.Exists("Карты/cards.json")){MessageBox.Show("Сначала извлеки весь архив и запусти игру из папки Friends.");return;}
 using(var f=new StartGame()){if(args.Length>0&&args[0]=="--check"){Environment.ExitCode=f.Controls.Count==9?0:1;return;}Application.Run(f);}
 }
}

