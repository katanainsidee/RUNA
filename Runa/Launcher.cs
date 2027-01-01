using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
using System.Reflection;
[assembly:AssemblyTitle("RUNA")]
[assembly:AssemblyProduct("RUNA · Студия клипов")]
[assembly:AssemblyVersion("2.0.0.0")]
class Launcher {
    [STAThread]
    static void Main(){
        try {
            string root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Runa");
            string exe=Path.Combine(root,@"runtime\pythonw.exe");
            if(!File.Exists(exe) || !File.Exists(Path.Combine(root,"server.py")))
                throw new FileNotFoundException("Рядом с RUNA.exe должна находиться папка Runa со всеми компонентами.");
            var start=new ProcessStartInfo(exe,"-E -s -B server.py");
            start.WorkingDirectory=root;
            start.UseShellExecute=false;
            start.CreateNoWindow=true;
            Process.Start(start);
        } catch(Exception e) {
            MessageBox.Show(e.Message,"RUNA",MessageBoxButtons.OK,MessageBoxIcon.Error);
        }
    }
}
