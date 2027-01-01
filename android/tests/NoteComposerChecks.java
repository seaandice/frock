package io.moyu.frock.capture;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Collections;
import org.json.*;
import static io.moyu.frock.capture.NoteComposer.*;

public final class NoteComposerChecks {
    static void check(boolean good){if(!good)throw new AssertionError();}
    static void reject(String body)throws Exception{
        try{NoteComposer.render("示例",body,BOARD);throw new AssertionError("limit");}
        catch(IllegalArgumentException expected){}
    }
    public static void main(String[] args)throws Exception{
        String outline=NoteComposer.clean("```markdown\r\n# 线性回归\r\n- 确定假设 | 记录数据\n  - 采集样本\n    - 记录误差\n  - 验证结果\n- 梯度下降｜更新参数\n```");
        check("线性回归".equals(NoteComposer.heading(outline)));
        String markdown=NoteComposer.render("课堂笔记",outline,MD);
        check(markdown.startsWith("# 线性回归\n- 确定")&&markdown.endsWith("\n"));
        check(NoteComposer.render("标题","正文",MD).equals("# 标题\n\n正文\n"));
        String graph=NoteComposer.render("课堂笔记",outline,BOARD);
        JSONObject canvas=new JSONObject(graph);
        JSONArray nodes=canvas.getJSONArray("nodes"),edges=canvas.getJSONArray("edges");
        check(nodes.length()==6&&edges.length()==5);
        check(nodes.getJSONObject(0).getString("moyuTitle").equals("线性回归"));
        check(nodes.getJSONObject(5).getString("text").equals("更新参数"));
        for(int i=0;i<nodes.length();i++){
            JSONObject n=nodes.getJSONObject(i);
            for(int j=i+1;j<nodes.length();j++){
                JSONObject m=nodes.getJSONObject(j);
                if(m.getInt("x")==n.getInt("x"))check(n.getInt("y")+n.getInt("height")<m.getInt("y"));
            }
        }
        boolean child=false;
        for(int i=0;i<edges.length();i++){
            JSONObject edge=edges.getJSONObject(i);
            if(edge.getString("toNode").equals("n4"))child=edge.getString("fromNode").equals("n1");
        }
        check(child);
        reject(String.join("",Collections.nCopies(60,"- 项目\n")));
        reject(String.join("",Collections.nCopies(4096,"很长的内容")));
        check(NoteComposer.prompt(true,"公式").contains("公式"));
        check(NoteComposer.render("插图","",BOARD).contains("插图"));
        check(NoteComposer.render("插图","",HTML).isEmpty());
        String caption="  A → B\n  ∧\n补充 <符号> / &";
        check(NoteComposer.render("插图",caption,HTML).equals(caption));
        check(folderName("  笔记 /  第一章：箭头→符号  ","").equals("笔记 第一章：箭头→符号"));
        check(folderName("笔记"," 第一讲 ").equals("第一讲"));
        check(folderName("assets","").equals("assets 笔记"));
        check(folderName(".."," ").equals("未命名笔记"));
        String limit=String.join("",Collections.nCopies(52,"书"));
        check(folderName("标题",limit).equals(limit));
        check(folderName(limit+"页","").equals(limit));
        for(String invalid:new String[]{"..",".点开头","../外部","目录/下级","\\目录","x:y","ASSETS","测试.app","a.bundle","x.PhotosLibrary",
                limit+"页","x*y","x?>y","x%y","x[y]","x\"y","x#y","x|y","x  y"}){
            try{folderName("标题",invalid);throw new AssertionError(invalid);}
            catch(IllegalArgumentException expected){}
        }
        if(args.length>0){
            Files.write(new File(args[0],"demo.canvas").toPath(),graph.getBytes(StandardCharsets.UTF_8));
            Files.write(new File(args[0],"demo.md").toPath(),markdown.getBytes(StandardCharsets.UTF_8));
        }
        System.out.println("PASS original photo caption and folder names, Markdown, heading, outline hierarchy, layout, graph limits");
    }
}
