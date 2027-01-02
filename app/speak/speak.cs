// Speaks lines sent by the app, through Tolk (NVDA, JAWS, or Windows speech if neither is running).
// Input, one message per line, UTF-8:  1<tab>text  stops current speech first;  0<tab>text  waits its turn.
//   f<tab>program  brings that program's window to the front. Only for when setup has just opened it.
// When the app closes or crashes, the input ends and Tolk is unloaded.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class Speak
{
    const CallingConvention C = CallingConvention.Cdecl;
    [DllImport("Tolk.dll", CallingConvention = C)] static extern void Tolk_TrySAPI([MarshalAs(UnmanagedType.I1)] bool on);
    [DllImport("Tolk.dll", CallingConvention = C)] static extern void Tolk_Load();
    [DllImport("Tolk.dll", CallingConvention = C)] static extern void Tolk_Unload();
    [DllImport("Tolk.dll", CallingConvention = C)] static extern IntPtr Tolk_DetectScreenReader();
    [DllImport("Tolk.dll", CallingConvention = C, CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.I1)] static extern bool Tolk_Output(string text, [MarshalAs(UnmanagedType.I1)] bool interrupt);

    delegate bool EachWindow(IntPtr window, IntPtr extra);
    [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow each, IntPtr extra);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr window);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr window);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool on);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();

    static bool Owns(string program, IntPtr window)
    {
        uint id;
        if (window == IntPtr.Zero || GetWindowThreadProcessId(window, out id) == 0) return false;
        try { using (var p = Process.GetProcessById((int)id)) return p.ProcessName == program; }
        catch (ArgumentException) { return false; }
    }

    // Windows does not let a program that setup started take the front by itself, so the keyboard stays on the desktop.
    // Sharing input with both the window in front and the game's own window, for the length of the call, gets this through.
    // Sharing with only the window in front is enough from inside the program (KeyQuest), but failed every time from here.
    // It keeps asking for a second after the window is there, then stops, so someone who leaves on purpose can.
    static void BringForward(string program, TextWriter answers)
    {
        IntPtr window = IntPtr.Zero;
        EachWindow find = (w, x) => { if (IsWindowVisible(w) && GetWindowTextLength(w) > 0 && Owns(program, w)) window = w; return window == IntPtr.Zero; };
        for (int i = 0; i < 100 && window == IntPtr.Zero; i++) { EnumWindows(find, IntPtr.Zero); if (window == IntPtr.Zero) Thread.Sleep(100); }
        int tries = 0;
        for (int i = 0; i < 5 && window != IntPtr.Zero; i++)
        {
            IntPtr front = GetForegroundWindow();
            if (!Owns(program, front))
            {
                tries++;
                uint id, ours = GetCurrentThreadId(), game = GetWindowThreadProcessId(window, out id);
                uint theirs = front == IntPtr.Zero ? 0 : GetWindowThreadProcessId(front, out id);
                bool shared = theirs != 0 && !IsHungAppWindow(front) && AttachThreadInput(ours, theirs, true);
                bool sharedGame = !IsHungAppWindow(window) && AttachThreadInput(ours, game, true);
                BringWindowToTop(window);
                SetForegroundWindow(window);
                if (sharedGame) AttachThreadInput(ours, game, false);
                if (shared) AttachThreadInput(ours, theirs, false);
            }
            Thread.Sleep(250);
        }
        answers.WriteLine("front: " + (Owns(program, GetForegroundWindow()) ? "yes" : "no") + ", tries " + tries);
    }

    static int Main()
    {
        Environment.CurrentDirectory = AppDomain.CurrentDomain.BaseDirectory;
        Tolk_TrySAPI(true);
        Tolk_Load();
        try
        {
            var answers = TextWriter.Synchronized(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
            answers.WriteLine("reader " + (Marshal.PtrToStringUni(Tolk_DetectScreenReader()) ?? "none"));
            var lines = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            string line;
            while ((line = lines.ReadLine()) != null)
            {
                if (line.Length < 3 || line[1] != '\t') continue;
                string rest = line.Substring(2);
                if (line[0] == 'f') new Thread(() => BringForward(rest, answers)) { IsBackground = true }.Start();
                else if (!Tolk_Output(rest, line[0] == '1')) answers.WriteLine("failed");
            }
        }
        finally { Tolk_Unload(); }
        return 0;
    }
}
