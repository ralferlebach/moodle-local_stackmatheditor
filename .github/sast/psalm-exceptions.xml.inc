        <!--
            Psalm exceptions for local_stackmatheditor (#121 AK03). Every entry names its cause, its
            scope and the size of what it covers. The sizes come from runs of run-psalm.sh with an
            empty exceptions file (PSALM_EXCEPTIONS) on Moodle 4.5 and 5.3, build 2026120802;
            docs/SAST.md has the table. Scopes are files, never the whole plugin, except for the one
            rule that is about the PHP version. The negative tests in
            tests/security/sast_checks_test.sh make sure a finding outside these entries still fails.

            MissingClassConstType (31 constants in 8 files): typed class constants need PHP 8.3; the
            plugin supports Moodle 4.5 on PHP 8.1 (version.php), so the constants stay untyped and
            carry a @var docblock instead. A language-version rule, so the scope is the plugin.
        -->
        <MissingClassConstType errorLevel="suppress" />
        <!--
            UnresolvableInclude (14 includes in 9 files): Moodle's include idiom
            require_once($CFG->libdir . '/...') / ($CFG->dirroot . '/...') is resolved at runtime;
            the declarations behind it reach Psalm through the bootstrap, the extraFiles and the
            library stubs. Only the files that use the idiom; every listed include is of that form.
        -->
        <UnresolvableInclude>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/adaptivequiz_view.php" />
                <file name="PLUGIN_DIR/classes/attempt_view.php" />
                <file name="PLUGIN_DIR/classes/output/editor_injector.php" />
                <file name="PLUGIN_DIR/classes/output/freetext_tiny.php" />
                <file name="PLUGIN_DIR/classes/quiz_helper.php" />
                <file name="PLUGIN_DIR/classes/stack_inputs.php" />
                <file name="PLUGIN_DIR/cli/diagnose_legacy_config.php" />
                <file name="PLUGIN_DIR/cli/repair_config.php" />
                <file name="PLUGIN_DIR/classes/configure_controller.php" />
            </errorLevel>
        </UnresolvableInclude>
        <!--
            Docblock trust: Moodle documents ids and times as int and $PAGE->cm / get_coursemodule_*
            results as objects, while the database drivers return strings and the lookups return
            false or null for a missing module. The plugin casts and checks on purpose; Psalm would
            have the casts and checks removed because the docblock "already" says otherwise.
            RedundantCastGivenDocblockType: 10 casts in 6 files.
            RedundantConditionGivenDocblockType: 4 checks in 4 files.
            DocblockTypeContradiction: 6 checks in 3 files.
        -->
        <RedundantCastGivenDocblockType>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/admin_setting_max_dimension.php" />
                <file name="PLUGIN_DIR/classes/hook_callbacks.php" />
                <file name="PLUGIN_DIR/classes/observer.php" />
                <file name="PLUGIN_DIR/classes/output/editor_injector.php" />
                <file name="PLUGIN_DIR/classes/quiz_helper.php" />
                <file name="PLUGIN_DIR/lib.php" />
            </errorLevel>
        </RedundantCastGivenDocblockType>
        <RedundantConditionGivenDocblockType>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/admin_setting_multiselect_sized.php" />
                <file name="PLUGIN_DIR/classes/output/configure_injector.php" />
                <file name="PLUGIN_DIR/classes/quiz_helper.php" />
                <file name="PLUGIN_DIR/lib.php" />
            </errorLevel>
        </RedundantConditionGivenDocblockType>
        <DocblockTypeContradiction>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/admin_setting_multiselect_sized.php" />
                <file name="PLUGIN_DIR/classes/quiz_helper.php" />
                <file name="PLUGIN_DIR/lib.php" />
            </errorLevel>
        </DocblockTypeContradiction>
        <!--
            RiskyTruthyFalsyComparison (19 comparisons in 9 files): Moodle ids start at 1, so 0, ''
            and null all mean "none"; the plugin tests them for truthiness, as Moodle does. Not a
            type error. Only the files that do it.
        -->
        <RiskyTruthyFalsyComparison>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/admin_setting_multiselect_sized.php" />
                <file name="PLUGIN_DIR/classes/config_manager.php" />
                <file name="PLUGIN_DIR/classes/context_resolver.php" />
                <file name="PLUGIN_DIR/classes/dependency_resolver.php" />
                <file name="PLUGIN_DIR/classes/external/get_config.php" />
                <file name="PLUGIN_DIR/classes/form/configure_form.php" />
                <file name="PLUGIN_DIR/classes/output/editor_injector.php" />
                <file name="PLUGIN_DIR/classes/quiz_helper.php" />
                <file name="PLUGIN_DIR/db/upgrade.php" />
            </errorLevel>
        </RiskyTruthyFalsyComparison>
        <!--
            PropertyNotSetInConstructor (9 on 5.3, 5 on 4.5): Moodle's admin settings declare
            properties their constructors do not set ($choices/$optgroups are filled by
            load_choices(), 5.x adds $searchmatchtype); the plugin's four settings subclass them and
            inherit that.
        -->
        <PropertyNotSetInConstructor>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/admin_setting_multiselect_sized.php" />
                <file name="PLUGIN_DIR/classes/admin_setting_max_dimension.php" />
                <file name="PLUGIN_DIR/classes/admin_setting_input_methods.php" />
                <file name="PLUGIN_DIR/classes/admin_setting_variables.php" />
            </errorLevel>
        </PropertyNotSetInConstructor>
        <!--
            TypeDoesNotContainType, UnsafeInstantiation (1 each): the class of an input method is found by the
            name of its subplugin, as Moodle does for every plugin type; is_subclass_of() on the line before
            the instantiation decides. The constructor of an input method takes nothing
            (docs/INPUT-METHODS.md).
        -->
        <TypeDoesNotContainType>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/input_methods.php" />
            </errorLevel>
        </TypeDoesNotContainType>
        <UnsafeInstantiation>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/input_methods.php" />
            </errorLevel>
        </UnsafeInstantiation>
        <!--
            ImplementedParamTypeMismatch (1): core_privacy's interface documents its parameter as
            "context" inside its own namespace, which Psalm reads as
            core_privacy\local\request\context; Moodle means \context.
        -->
        <ImplementedParamTypeMismatch>
            <errorLevel type="suppress">
                <file name="PLUGIN_DIR/classes/privacy/provider.php" />
            </errorLevel>
        </ImplementedParamTypeMismatch>
        <!--
            ArgumentTypeCoercion (1, 5.3 only): Moodle 5.x moved navigation_node to
            core\navigation\navigation_node and kept the old name as an alias; Psalm sees the alias
            (psalm-aliases.php) as a subclass, so passing the 5.x object to the plugin's
            navigation_node parameter reads as a coercion. On 4.5 the class is navigation_node itself.
        -->
        <ArgumentTypeCoercion>
            <errorLevel type="suppress">
                <referencedFunction name="local_stackmatheditor_find_restore_key" />
            </errorLevel>
        </ArgumentTypeCoercion>
