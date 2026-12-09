        <!--
            Psalm exceptions for local_stackmatheditor (#121). Every entry names the reason; the
            negative tests in tests/security/sast_checks_test.sh make sure a finding outside these
            entries still fails the run.

            MissingClassConstType: typed class constants need PHP 8.3; the plugin supports
            Moodle 4.5 on PHP 8.1 (version.php), so the constants stay untyped and carry a
            @var docblock instead.
        -->
        <MissingClassConstType errorLevel="suppress" />
        <!--
            UnresolvableInclude: Moodle's include idiom require_once($CFG->dirroot . '/...') is
            resolved at runtime; the declarations behind it reach Psalm through the bootstrap,
            the extraFiles and the library stubs. Restricted to that idiom by the pattern below.
        -->
        <UnresolvableInclude>
            <errorLevel type="suppress">
                <directory name="PLUGIN_DIR" />
            </errorLevel>
        </UnresolvableInclude>
        <!--
            Docblock trust: Moodle documents ids and times as int, the database drivers return
            strings. The plugin casts on purpose; Psalm would have the casts and the checks on
            them removed because the docblock "already" says int. Kept, and not reported.
        -->
        <RedundantCastGivenDocblockType errorLevel="suppress" />
        <RedundantConditionGivenDocblockType errorLevel="suppress" />
        <DocblockTypeContradiction errorLevel="suppress" />
        <!--
            RiskyTruthyFalsyComparison: Moodle ids start at 1, so 0, '' and null all mean "none";
            the plugin tests them for truthiness, as Moodle does. Not a type error.
        -->
        <RiskyTruthyFalsyComparison errorLevel="suppress" />
        <!--
            Moodle's admin settings declare properties their constructors do not set
            ($choices/$optgroups are filled by load_choices(), 5.x adds $searchmatchtype); the
            plugin's two settings subclass them and inherit that.
        -->
        <PropertyNotSetInConstructor>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/admin_setting_multiselect_sized.php" />
                <file name="PLUGIN_DIR/classes/admin_setting_max_dimension.php" />
            </errorLevel>
        </PropertyNotSetInConstructor>
        <!--
            core_privacy's interface documents its parameter as "context" inside its own namespace,
            which Psalm reads as core_privacy\local\request\context; Moodle means \context.
        -->
        <ImplementedParamTypeMismatch>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/privacy/provider.php" />
            </errorLevel>
        </ImplementedParamTypeMismatch>
        <!--
            Moodle 5.x moved navigation_node to core\navigation\navigation_node and kept the old
            name as an alias; Psalm sees the alias (psalm-aliases.php) as a subclass, so passing
            the 5.x object to the plugin's navigation_node parameter reads as a coercion. On 4.5
            the class is navigation_node itself.
        -->
        <ArgumentTypeCoercion>
            <errorLevel type="suppress">
                <referencedFunction name="local_stackmatheditor_find_restore_key" />
            </errorLevel>
        </ArgumentTypeCoercion>
