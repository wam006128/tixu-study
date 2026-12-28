package app.tixu.study;

import android.app.Activity;
import android.content.Intent;

/** Fixed local navigation shared by the app and the embedded library. */
public final class TiXu {
    public enum Page { HOME, LIBRARY, PLAN, IMPORT }

    private static final String EXTRA_PAGE = "app.tixu.study.PAGE";

    private TiXu() {}

    public static void open(Activity host, Page page) {
        Intent intent = new Intent(host, MainActivity.class);
        intent.putExtra(EXTRA_PAGE, page.name());
        host.startActivity(intent);
    }

    static String startPage(Intent intent) {
        String page = intent.getStringExtra(EXTRA_PAGE);
        if (Page.PLAN.name().equals(page)) return "#plan";
        if (Page.LIBRARY.name().equals(page)) return "#library";
        if (Page.IMPORT.name().equals(page)) return "#import";
        return "#home";
    }
}
